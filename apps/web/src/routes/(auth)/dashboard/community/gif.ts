import { PUBLIC_SERVER_URL } from "$app/env/public";

const LINK = /https:\/\/[^\s<>"]+/g;
// Giphy and Tenor pages match too. The server checks what it really is.
const GIF = /gif|\.webp\b/i;
const MAX_GIFS = 3;

export function splitGifs(text: string) {
    const parts: { text: string; gif: boolean }[] = [];
    let end = 0;
    for (const match of [...text.matchAll(LINK)].filter(([link]) => GIF.test(link)).slice(0, MAX_GIFS)) {
        parts.push({ text: text.slice(end, match.index), gif: false }, { text: match[0], gif: true });
        end = match.index + match[0].length;
    }
    parts.push({ text: text.slice(end), gif: false });
    return parts.filter((part) => part.text);
}

export const gifUrl = (link: string) => `${PUBLIC_SERVER_URL}/community/gif?url=${encodeURIComponent(link)}`;
