const CDN_HOSTS = new Set(["cdn.discordapp.com", "media.discordapp.net"]);
const SIZES = [16, 32, 64, 128, 256, 512, 1024, 2048, 4096];

export function defaultAvatar(discordId?: string | null): string {
    const index = discordId && /^\d{17,20}$/.test(discordId) ? (BigInt(discordId) >> 22n) % 6n : 0;
    return `https://cdn.discordapp.com/embed/avatars/${index}.png`;
}

export type DiscordImage = { still: string; animated: string | null };

export function discordImage(src: string, cssPixels: number): DiscordImage {
    const url = URL.canParse(src) ? new URL(src) : null;
    const file = url && CDN_HOSTS.has(url.hostname) ? /^(.*\/(?:a_)?[0-9a-f]{32})\.(?:gif|png|jpe?g|webp)$/.exec(url.pathname) : null;
    if (!url || !file) return { still: src, animated: null };

    const wanted = cssPixels * Math.min(Math.ceil(globalThis.devicePixelRatio || 1), 3);
    const size = SIZES.find((step) => step >= wanted) ?? 4096;
    const base = `https://${url.hostname}${file[1]}.webp?size=${size}`;
    // Newer animated avatars have no `a_` prefix, so ask for every one. Still ones come back unchanged.
    return { still: base, animated: `${base}&animated=true` };
}
