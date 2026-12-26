import { config } from "@/lib/config";
import { amount, type StrikeNoticeItem } from "@/lib/strikes/rules";
import {
    ActionRowBuilder,
    ButtonBuilder,
    ButtonStyle,
    ContainerBuilder,
    escapeMarkdown,
    MessageFlags,
    SectionBuilder,
    TextDisplayBuilder,
    ThumbnailBuilder,
    time,
    TimestampStyles,
    type RESTPostAPIChannelMessageJSONBody,
} from "discord.js";
import { fromMarkdown } from "mdast-util-from-markdown";

type Message = RESTPostAPIChannelMessageJSONBody;
type Block = { head: string; lines: { text: string; discordId: string | null }[] };
type Mentions = Map<string, { discordId: string }>;

const RED = 0xd23624;
const AMBER = 0xe68e2e;
// Discord allows 4,000 characters and 100 pinged people in one message.
const MAX_TEXT = 3200;
const MAX_PINGS = 90;

const clean = (text: string) =>
    escapeMarkdown(text, { maskedLink: true, heading: true, bulletedList: true, numberedList: true }).replace(/@/g, "@\u200b");

type Node = { type: string; children?: Node[]; value?: string; ordered?: boolean | null; start?: number | null };

/** Rebuilds a note from its parsed form, so typed text can't turn into pings, links or headings. */
export function noteText(markdown: string) {
    const render = (node: Node, depth: number): string => {
        const inner = (join: string) => (node.children ?? []).map((child) => render(child, depth)).join(join);
        if (node.type === "text") return clean(node.value ?? "");
        if (node.type === "break") return "\n";
        if (node.type === "strong") return `**${inner("")}**`;
        if (node.type === "emphasis") return `*${inner("")}*`;
        if (node.type === "list") {
            return (node.children ?? [])
                .map((item, i) => {
                    const mark = node.ordered ? `${(node.start ?? 1) + i}.` : "-";
                    return `${"  ".repeat(depth)}${mark} ${(item.children ?? []).map((child) => render(child, depth + 1)).join("\n")}`;
                })
                .join("\n");
        }
        return inner(node.type === "root" ? "\n" : "");
    };
    return render(fromMarkdown(markdown), 0);
}

export const pointsText = (n: number) => String(Math.round(n * 10) / 10);

function split(blocks: Block[], used: number, reserved: number): Block[][] {
    const pages: Block[][] = [];
    let page: Block[] = [];
    let length = used + reserved;
    let pings = 0;
    for (const { head, lines } of blocks) {
        let current: Block | null = null;
        for (const line of lines) {
            const cost = line.text.length + 1 + (current ? 0 : head.length + 1);
            if (page.length && (length + cost > MAX_TEXT || pings >= MAX_PINGS)) {
                pages.push(page);
                page = [];
                length = reserved;
                pings = 0;
                current = null;
            }
            if (!current) {
                current = { head, lines: [] };
                page.push(current);
                length += head.length + 1;
            }
            current.lines.push(line);
            length += line.text.length + 1;
            if (line.discordId) pings++;
        }
    }
    if (page.length) pages.push(page);
    return pages;
}

function build(input: {
    id: number;
    clanTag: string;
    badge: string | null;
    color: number;
    title: string;
    intro: string[];
    note: string | null;
    blocks: Block[];
    footer: string;
}): Message[] {
    const url = `${config.JPA_APP_URL.replace(/\/$/, "")}/strikes?clan=${input.clanTag.replace(/^#/, "")}`;
    const button = new ActionRowBuilder<ButtonBuilder>().addComponents(
        new ButtonBuilder().setStyle(ButtonStyle.Link).setLabel("See all strikes").setEmoji({ name: "🚨" }).setURL(url),
    );
    const note = input.note ? noteText(input.note) : "";
    const pages = split(input.blocks, input.intro.join("\n").length, note.length);
    return pages.map((page, i) => {
        const container = new ContainerBuilder().setAccentColor(input.color);
        const last = i === pages.length - 1;
        const texts = [
            ...(i === 0 ? [[`## ${input.title}`, ...input.intro].join("\n")] : []),
            page.map(({ head, lines }) => [head, ...lines.map((line) => line.text)].join("\n")).join("\n"),
            ...(last ? [[...(note ? [note] : []), `-# ${input.footer}`].join("\n")] : []),
        ].map((text) => new TextDisplayBuilder().setContent(text));
        if (i === 0 && input.badge)
            container.addSectionComponents(
                new SectionBuilder().addTextDisplayComponents(texts).setThumbnailAccessory(new ThumbnailBuilder().setURL(input.badge)),
            );
        else container.addTextDisplayComponents(texts);
        const users = [...new Set(page.flatMap((block) => block.lines.flatMap((line) => line.discordId ?? [])))];
        return {
            flags: MessageFlags.IsComponentsV2,
            allowed_mentions: { parse: [], users },
            // Discord drops a repeat with the same nonce, so a retry can't ping people twice.
            nonce: `strike-${input.id}-${i}`,
            enforce_nonce: true,
            components: last ? [container.toJSON(), button.toJSON()] : [container.toJSON()],
        };
    });
}

const code = (text: string) => `\`${text.replaceAll("`", "'")}\``;

const mention = (name: string, discordId: string | null) => (discordId ? `<@${discordId}> (${code(name)})` : code(name));

type Base = { id: number; clanTag: string; clanName: string; badge: string | null; note: string | null; owners: Mentions };

type Entry = { points: number; reason: string; context: string | null; createdAt: Date };
export type StruckPlayer = { playerTag: string; playerName: string; total: number; added: Entry[]; earlier: Entry[] };

const MAX_ADDED = 4;
const MAX_EARLIER = 5;

const signed = (n: number) => code(`${n < 0 ? "−" : "+"}${pointsText(Math.abs(n))}`);

export function strikesMessages({ owners, players, ...post }: Base & { players: StruckPlayer[]; kickAt: number }): Message[] {
    const added = players.flatMap((p) => p.added);
    const contexts = new Set(added.map((e) => e.context));
    const shared = contexts.size === 1 ? added[0]!.context : null;
    const describe = (e: Entry) => `**${clean(e.reason)}**${e.context && !shared ? ` · ${clean(e.context)}` : ""}`;
    const who = (p: StruckPlayer) => {
        const discordId = owners.get(p.playerTag)?.discordId ?? null;
        return { discordId, text: mention(p.playerName, discordId) };
    };
    const full = (p: StruckPlayer) => {
        const { discordId, text } = who(p);
        const hidden = Math.max(0, p.added.length - MAX_ADDED) + Math.max(0, p.earlier.length - MAX_EARLIER);
        const rows = [
            ...p.added.slice(0, MAX_ADDED).map((e) => `${signed(e.points)} ${describe(e)} · new`),
            ...p.earlier.slice(0, MAX_EARLIER).map((e) => `${signed(e.points)} ${clean(e.reason)} · ${time(e.createdAt, TimestampStyles.ShortDate)}`),
            ...(hidden ? [`and ${hidden} more`] : []),
        ];
        return { discordId, text: [`${text} **${pointsText(p.total)}** / ${pointsText(post.kickAt)}`, ...rows.map((row) => `> ${row}`)].join("\n") };
    };

    const sections = Map.groupBy(
        players.toSorted((a, b) => b.total - a.total || a.playerName.localeCompare(b.playerName)),
        (p) => (!p.total ? "clear" : p.total >= post.kickAt ? "limit" : p.earlier.length ? "before" : "first"),
    );
    const blocks = (
        [
            ["limit", "⛔ At the kick limit"],
            ["before", "⚠️ Had strikes before"],
            ["first", "🆕 First strike"],
            ["clear", "✅ No strikes left"],
        ] as const
    ).flatMap(([kind, title]): Block[] => {
        const list = sections.get(kind) ?? [];
        const short = (p: StruckPlayer) => (kind === "first" || kind === "clear") && p.added.length === 1;
        const long = list.filter((p) => !short(p));
        const groups = Map.groupBy(list.filter(short), ({ added: [e] }) => `${signed(e!.points)} ${describe(e!)}`);
        const parts: Block[] = [
            ...(long.length ? [{ head: "", lines: long.map(full) }] : []),
            ...[...groups].map(([head, group]) => ({
                head,
                lines: group.map(who).map(({ discordId, text }) => ({ discordId, text: `> ${text}` })),
            })),
        ];
        return parts.map((part, i) => (i ? part : { ...part, head: [`### ${title}`, part.head].filter(Boolean).join("\n") }));
    });

    const sum = added.reduce((total, e) => total + e.points, 0);
    const summary = [
        ...(shared ? [`${shared.startsWith("vs ") ? "⚔️ " : ""}${clean(shared)}`] : []),
        `${players.length} player${players.length === 1 ? "" : "s"}`,
        `**${sum < 0 ? "−" : "+"}${pointsText(Math.abs(sum))}**`,
    ];
    const struck = added.some((e) => e.points > 0);
    return build({
        ...post,
        color: struck ? RED : 0x58a221,
        title: `${struck ? "🚨 New strikes" : "✅ Strikes removed"} · ${clean(post.clanName)}`,
        intro: [summary.join(" · ")],
        blocks,
        footer: `${pointsText(post.kickAt)} strikes and you can be kicked. Think one is wrong? Tell your leaders.`,
    });
}

const NEEDS = { donations: ["🎁", "donated + received"], attacks: ["⚔️", "attacks won"] } as const;

export function noticeMessages({ owners, ...post }: Base & { items: StrikeNoticeItem[]; endsAt: Date }): Message[] {
    const blocks = (["donations", "attacks"] as const).flatMap((kind): Block[] => {
        const items = post.items.filter((item) => item.kind === kind).toSorted((a, b) => b.value - a.value);
        if (!items.length) return [];
        const [emoji, label] = NEEDS[kind];
        return [
            {
                head: `${emoji} **${amount(items[0]!.target)}** ${label}`,
                lines: items.map((item) => {
                    const discordId = owners.get(item.playerTag)?.discordId ?? null;
                    return { text: `> ${mention(item.playerName, discordId)} · **${amount(item.value)}** / ${amount(item.target)}`, discordId };
                }),
            },
        ];
    });
    return build({
        ...post,
        color: AMBER,
        title: `⏳ Behind this season · ${clean(post.clanName)}`,
        intro: [`Season ends ${time(post.endsAt, TimestampStyles.RelativeTime)}. Catch up before then to avoid a strike.`],
        blocks,
        footer: "Can't make it this season? Tell your leaders early.",
    });
}
