import { config } from "@/lib/config";
import { AMBER, buildPost, clean, code, mention, type Block, type Message } from "@/lib/discord/post";
import { amount, type StrikeNoticeItem } from "@/lib/strikes/rules";
import { time, TimestampStyles } from "discord.js";

type Mentions = Map<string, { discordId: string }>;

const RED = 0xd23624;
const GREEN = 0x58a221;

export const pointsText = (n: number) => String(Math.round(n * 10) / 10);

const strikesButton = (clanTag: string) => ({
    label: "See all strikes",
    emoji: "🚨",
    url: `${config.JPA_APP_URL.replace(/\/$/, "")}/strikes?clan=${clanTag.replace(/^#/, "")}`,
});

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
        return { discordId, text: mention([p.playerName], discordId) };
    };
    const full = (p: StruckPlayer) => {
        const { discordId, text } = who(p);
        const rows = (entries: Entry[], most: number, row: (e: Entry) => string) => [
            ...entries.slice(0, most).map(row),
            ...(entries.length > most ? [`and ${entries.length - most} more`] : []),
        ];
        const earlier = (e: Entry) => `${signed(e.points)} ${clean(e.reason)} · ${time(e.createdAt, TimestampStyles.ShortDate)}`;
        return {
            discordId,
            text: [
                `${text} **${pointsText(p.total)}** / ${pointsText(post.kickAt)}`,
                ...rows(p.added, MAX_ADDED, (e) => `${signed(e.points)} ${describe(e)}`).map((row) => `> ${row}`),
            ].join("\n"),
            folded: p.earlier.length
                ? [`**${clean(p.playerName)}**`, ...rows(p.earlier, MAX_EARLIER, earlier).map((row) => `> ${row}`)].join("\n")
                : undefined,
        };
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
    return buildPost({
        ...post,
        nonce: `strike-${post.id}`,
        button: strikesButton(post.clanTag),
        color: struck ? RED : GREEN,
        title: `${struck ? "🚨 New strikes" : "✅ Strikes removed"} · ${clean(post.clanName)}`,
        intro: [summary.join(" · ")],
        blocks,
        foldLabel: "Earlier strikes",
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
                    return { text: `> ${mention([item.playerName], discordId)} · **${amount(item.value)}** / ${amount(item.target)}`, discordId };
                }),
            },
        ];
    });
    return buildPost({
        ...post,
        nonce: `strike-${post.id}`,
        button: strikesButton(post.clanTag),
        color: AMBER,
        title: `⏳ Behind this season · ${clean(post.clanName)}`,
        intro: [`Season ends ${time(post.endsAt, TimestampStyles.RelativeTime)}. Catch up before then to avoid a strike.`],
        blocks,
        footer: "Can't make it this season? Tell your leaders early.",
    });
}
