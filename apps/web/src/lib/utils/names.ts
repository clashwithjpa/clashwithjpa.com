import { getCocPlayer } from "@repo/clashofclans-client";

const LOOKUP_MS = 1500;

export function lookupName(tag: string): Promise<string> {
    const lookup = getCocPlayer({ path: { tag } })
        .then((resp) => resp.data?.data.player.name || tag)
        .catch(() => tag);
    return Promise.race([lookup, new Promise<string>((resolve) => setTimeout(resolve, LOOKUP_MS, tag))]);
}

export function listNames(names: string[], total = names.length, max = 3): string {
    const shown = names.slice(0, max);
    const more = total - shown.length;
    if (more > 0) return `${shown.join(", ")} and ${more} more`;
    return shown.length > 1 ? `${shown.slice(0, -1).join(", ")} and ${shown.at(-1)}` : (shown[0] ?? "");
}

export const details = (...parts: (string | null | undefined | false)[]) => parts.filter(Boolean).join(" · ") || undefined;
