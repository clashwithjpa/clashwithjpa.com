import {
    ActionRowBuilder,
    ButtonBuilder,
    ButtonStyle,
    CollapsibleBuilder,
    ContainerBuilder,
    escapeMarkdown,
    MessageFlags,
    SectionBuilder,
    TextDisplayBuilder,
    ThumbnailBuilder,
    ThumbnailSize,
    type RESTPostAPIChannelMessageJSONBody,
} from "discord.js";
import { fromMarkdown } from "mdast-util-from-markdown";

export type Message = RESTPostAPIChannelMessageJSONBody;
/** Don't put anyone who gets pinged in `folded`, it starts hidden. */
type Line = { text: string; discordId: string | null; folded?: string };
export type Block = { head: string; lines: Line[] };

export const AMBER = 0xe68e2e;
// Discord allows 4,000 characters and 100 pinged people in one message.
const MAX_TEXT = 3200;
const MAX_PINGS = 90;

export const clean = (text: string) =>
    escapeMarkdown(text, { maskedLink: true, heading: true, bulletedList: true, numberedList: true }).replace(/@/g, "@\u200b");

export const code = (text: string) => `\`${text.replaceAll("`", "'")}\``;

export const mention = (names: string[], discordId: string | null) => {
    const list = names.map(code).join(", ");
    return discordId ? `<@${discordId}> (${list})` : list;
};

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

function split(blocks: Block[], used: number, reserved: number): Block[][] {
    const pages: Block[][] = [];
    let page: Block[] = [];
    let length = used + reserved;
    let pings = 0;
    for (const { head, lines } of blocks) {
        let current: Block | null = null;
        for (const line of lines) {
            const size = line.text.length + 1 + (line.folded ? line.folded.length + 1 : 0);
            const cost = size + (current ? 0 : head.length + 1);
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
            length += size;
            if (line.discordId) pings++;
        }
    }
    if (page.length) pages.push(page);
    return pages;
}

export function buildPost(post: {
    nonce: string;
    color: number;
    badge: string | null;
    title: string;
    intro: string[];
    blocks: Block[];
    foldLabel?: string;
    extra?: { label: string; text: string } | null;
    note?: string | null;
    footer: string;
    button?: { label: string; emoji: string; url: string };
}): Message[] {
    const { badge, extra, button } = post;
    const note = post.note ? noteText(post.note) : "";
    const pages = split(post.blocks, post.intro.join("\n").length, note.length + (extra?.text.length ?? 0));
    return pages.map((page, i) => {
        const last = i === pages.length - 1;
        const container = new ContainerBuilder().setAccentColor(post.color);
        const text = (...lines: string[]) => new TextDisplayBuilder().setContent(lines.join("\n"));

        if (i === 0) {
            const header = text(`## ${post.title}`, ...post.intro);
            if (badge)
                container.addSectionComponents(
                    new SectionBuilder()
                        .addTextDisplayComponents(header)
                        .setThumbnailAccessory(new ThumbnailBuilder().setURL(badge).setSize(ThumbnailSize.Small)),
                );
            else container.addTextDisplayComponents(header);
        }

        container.addTextDisplayComponents(text(...page.flatMap(({ head, lines }) => [head, ...lines.map((line) => line.text)]).filter(Boolean)));

        const folded = page.flatMap((block) => block.lines.flatMap((line) => line.folded ?? []));
        const rows = [...(folded.length ? [{ label: post.foldLabel ?? "More", text: folded.join("\n") }] : []), ...(last && extra ? [extra] : [])];
        if (rows.length)
            container.addCollapsibleComponents(
                new CollapsibleBuilder().addItems(
                    rows.map((row) => ({ label: row.label, components: [new TextDisplayBuilder().setContent(row.text).toJSON()] })),
                ),
            );

        if (last) container.addTextDisplayComponents(text(...(note ? [note] : []), `-# ${post.footer}`));
        const openButton =
            last && button
                ? [
                      new ActionRowBuilder<ButtonBuilder>().addComponents(
                          new ButtonBuilder().setStyle(ButtonStyle.Link).setLabel(button.label).setEmoji({ name: button.emoji }).setURL(button.url),
                      ),
                  ]
                : [];
        return {
            flags: MessageFlags.IsComponentsV2,
            allowed_mentions: { parse: [], users: [...new Set(page.flatMap((block) => block.lines.flatMap((line) => line.discordId ?? [])))] },
            // Discord drops a repeat with the same nonce, so a retry can't ping people twice.
            nonce: `${post.nonce}-${i}`,
            enforce_nonce: true,
            components: [container, ...openButton].map((part) => part.toJSON()),
        };
    });
}
