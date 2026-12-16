import type { ContainerBuilder } from "discord.js";

const SITE = "Clash With JPA";
const THEME_COLOR = "#3a2314";

export type MetaCard = {
    title: string;
    description: string;
    url: string;
    image?: string | null;
    imageAlt?: string;
    imageSize?: "small" | "large";
    component: ReturnType<ContainerBuilder["toJSON"]>;
};

const escapeHtml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export function metaPageHtml(card: MetaCard): string {
    const title = escapeHtml(card.title);
    const fullTitle = escapeHtml(`${card.title} | ${SITE}`);
    const description = escapeHtml(card.description);
    const url = escapeHtml(card.url);
    const image = card.image ? escapeHtml(card.image) : null;
    const imageAlt = card.imageAlt ? escapeHtml(card.imageAlt) : null;
    // `<` is escaped so a value can't close the script tag early.
    const embed = JSON.stringify({ component: card.component }).replace(/</g, "\\u003c");

    const tags = [
        `<meta charset="utf-8" />`,
        `<title>${fullTitle}</title>`,
        `<meta name="description" content="${description}" />`,
        `<link rel="canonical" href="${url}" />`,
        `<meta name="theme-color" content="${THEME_COLOR}" />`,
        `<meta property="og:type" content="website" />`,
        `<meta property="og:site_name" content="${SITE}" />`,
        `<meta property="og:url" content="${url}" />`,
        `<meta property="og:title" content="${title}" />`,
        `<meta property="og:description" content="${description}" />`,
        image && `<meta property="og:image" content="${image}" />`,
        image && imageAlt && `<meta property="og:image:alt" content="${imageAlt}" />`,
        `<meta name="twitter:card" content="${card.imageSize === "large" ? "summary_large_image" : "summary"}" />`,
        `<meta name="twitter:title" content="${title}" />`,
        `<meta name="twitter:description" content="${description}" />`,
        image && `<meta name="twitter:image" content="${image}" />`,
        `<script id="discord:component-embed" type="application/json">${embed}</script>`,
    ].filter(Boolean);

    return `<!doctype html>\n<html lang="en">\n<head>\n${tags.join("\n")}\n</head>\n<body><a href="${url}">${fullTitle}</a></body>\n</html>`;
}
