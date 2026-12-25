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
        if (i === 0) {
            const intro = new TextDisplayBuilder().setContent([`## ${input.title}`, ...input.intro].join("\n"));
            if (input.badge)
                container.addSectionComponents(
                    new SectionBuilder().addTextDisplayComponents(intro).setThumbnailAccessory(new ThumbnailBuilder().setURL(input.badge)),
                );
            else container.addTextDisplayComponents(intro);
        }
        for (const { head, lines } of page) {
            container.addTextDisplayComponents(new TextDisplayBuilder().setContent([head, ...lines.map((l) => `> ${l.text}`)].join("\n")));
        }
        const last = i === pages.length - 1;
        if (last) {
            if (note) container.addTextDisplayComponents(new TextDisplayBuilder().setContent(note));
            container.addTextDisplayComponents(new TextDisplayBuilder().setContent(`-# ${input.footer}`));
        }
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

function mention(name: string, discordId: string | null) {
    return discordId ? `<@${discordId}> ${clean(name)}` : `**${clean(name)}**`;
}

type Base = { id: number; clanTag: string; clanName: string; badge: string | null; note: string | null; owners: Mentions };

export type PostedStrike = { playerTag: string; playerName: string; points: number; reason: string; context: string | null; total: number };

export function strikesMessages({ owners, ...post }: Base & { strikes: PostedStrike[]; kickAt: number }): Message[] {
    const contexts = [...new Set(post.strikes.map((s) => s.context))];
    const blocks = contexts.flatMap((context) => {
        const groups = new Map<string, Block>();
        for (const s of post.strikes.filter((s) => s.context === context).toSorted((a, b) => b.points - a.points)) {
            const key = JSON.stringify([s.points, s.reason]);
            const heading = context && !groups.size ? `### ${clean(context)}\n` : "";
            const sign = s.points > 0 ? "+" : "−";
            const group = groups.get(key) ?? { head: `${heading}**${sign}${pointsText(Math.abs(s.points))}** ${clean(s.reason)}`, lines: [] };
            const discordId = owners.get(s.playerTag)?.discordId ?? null;
            const limit = s.total >= post.kickAt ? " ⛔" : "";
            group.lines.push({
                text: `${mention(s.playerName, discordId)} · **${pointsText(s.total)}** / ${pointsText(post.kickAt)}${limit}`,
                discordId,
            });
            groups.set(key, group);
        }
        return [...groups.values()];
    });
    const added = post.strikes.some((s) => s.points > 0);
    return build({
        ...post,
        color: added ? RED : 0x58a221,
        title: `${added ? "🚨 New strikes" : "✅ Strikes removed"} · ${clean(post.clanName)}`,
        intro: [],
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
                    return { text: `${mention(item.playerName, discordId)} · **${amount(item.value)}** / ${amount(item.target)}`, discordId };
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
