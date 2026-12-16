/** The avatar Discord itself shows for someone without one. Without an ID it's the blurple one. */
export function defaultAvatar(discordId?: string | null): string {
    const index = discordId && /^\d{17,20}$/.test(discordId) ? (BigInt(discordId) >> 22n) % 6n : 0;
    return `https://cdn.discordapp.com/embed/avatars/${index}.png`;
}
