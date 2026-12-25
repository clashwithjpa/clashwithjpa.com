import type { MetaCard } from "@/lib/card/page";
import { published } from "@/lib/community/http";
import { gameLink, storedArmy, type Army } from "@/lib/community/links";
import { config } from "@/lib/config";
import { db } from "@/lib/db";
import { communityComment as comments, communityLike as likes, communityPost as posts, user } from "@/lib/db/schema";
import {
    ActionRowBuilder,
    ButtonBuilder,
    ButtonStyle,
    ContainerBuilder,
    escapeMarkdown,
    SectionBuilder,
    TextDisplayBuilder,
    ThumbnailBuilder,
    time,
    TimestampStyles,
} from "discord.js";
import { and, eq } from "drizzle-orm";

const ACCENT = 0xe68e2e;
const ASSETS = "https://assets.clashk.ing";
// Discord drops the whole card past 3,000 bytes.
const MAX_UNITS = 8;
const MAX_BUTTON_URL = 512;

const clean = (text: string) => escapeMarkdown(text, { maskedLink: true });

function units(items: { name: string; count?: number }[]) {
    const shown = items.slice(0, MAX_UNITS).map(({ name, count }) => (count ? `**${count}×** ${name}` : name));
    return shown.join(" · ") + (items.length > MAX_UNITS ? ` · +${items.length - MAX_UNITS} more` : "");
}

function armyLines({ main, heroes }: Army) {
    return [
        main.troops.length && `⚔️ ${units(main.troops)}`,
        main.spells.length && `🧪 ${units(main.spells)}`,
        main.siege.length && `🎈 ${units(main.siege)}`,
        heroes.length && `👑 ${units(heroes.map(({ name }) => ({ name })))}`,
    ].filter((line): line is string => !!line);
}

/** Anyone holding the link can read this card, so a base's layout link and screenshot stay out of it. */
export async function buildPostCard(id: number): Promise<MetaCard | null> {
    const [post] = await db
        .select({
            kind: posts.kind,
            title: posts.title,
            townHall: posts.townHall,
            layoutType: posts.layoutType,
            armyCode: posts.armyCode,
            army: posts.army,
            parserVersion: posts.parserVersion,
            dataVersion: posts.dataVersion,
            createdAt: posts.createdAt,
            author: user.name,
            likeCount: db.$count(likes, eq(likes.postId, posts.id)),
            commentCount: db.$count(comments, and(eq(comments.postId, posts.id), eq(comments.visibility, "published"))),
        })
        .from(posts)
        .innerJoin(user, eq(user.id, posts.authorUserId))
        .where(and(eq(posts.id, id), published));
    if (!post) return null;

    const url = `${config.JPA_APP_URL.replace(/\/$/, "")}/dashboard/community?post=${id}`;
    const army = storedArmy(post);
    const kind = post.kind === "army" ? "Army" : post.layoutType === "WB" ? "War base" : "Home village base";
    const label = post.townHall ? `Town Hall ${post.townHall} ${post.kind === "army" ? "army" : kind.toLowerCase()}` : kind;
    const icon = army?.main.troops.find((troop) => troop.icon)?.icon;
    const image = post.townHall ? `${ASSETS}/buildings/home-village/town_hall/level_${post.townHall}.webp` : icon ? `${ASSETS}/${icon}` : null;
    const imageAlt = post.townHall ? `Town Hall ${post.townHall}` : "Army";

    const intro = new TextDisplayBuilder().setContent(
        [
            `-# JPA COMMUNITY · ${label.toUpperCase()}`,
            `## [${clean(post.title)}](${url})`,
            `By **${clean(post.author)}** · ${time(post.createdAt, TimestampStyles.RelativeTime)}`,
        ].join("\n"),
    );
    const component = new ContainerBuilder().setAccentColor(ACCENT);
    if (image)
        component.addSectionComponents(
            new SectionBuilder().addTextDisplayComponents(intro).setThumbnailAccessory(new ThumbnailBuilder().setURL(image).setDescription(imageAlt)),
        );
    else component.addTextDisplayComponents(intro);

    const lines = army ? armyLines(army) : [];
    if (lines.length) component.addTextDisplayComponents(new TextDisplayBuilder().setContent(lines.join("\n")));

    const button = (text: string, emoji: string, href: string) =>
        new ButtonBuilder().setStyle(ButtonStyle.Link).setLabel(text).setEmoji({ name: emoji }).setURL(href);
    const buttons = new ActionRowBuilder<ButtonBuilder>().addComponents(button("View post", "👀", url));
    const clash = post.armyCode && gameLink(post.armyCode, null);
    if (clash && clash.length <= MAX_BUTTON_URL) buttons.addComponents(button("Open in Clash", "🎮", clash));
    component
        .addTextDisplayComponents(new TextDisplayBuilder().setContent(`-# ❤️ ${post.likeCount} · 💬 ${post.commentCount}`))
        .addActionRowComponents(buttons);

    return { title: post.title, description: `${label} by ${post.author}`, image, imageAlt, url, component: component.toJSON() };
}
