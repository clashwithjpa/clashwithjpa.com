import type { GetClanStrikesResponse, GetStrikeClansResponse } from "@repo/clashofclans-client";

export type Strikes = GetClanStrikesResponse["data"]["strikes"];
export type StrikePlayer = Strikes["players"][number];
export type StrikeClan = GetStrikeClansResponse["data"]["clans"][number];

export const points = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1));
export const strikeCount = (n: number) => `${points(n)} strike${n === 1 ? "" : "s"}`;

export const atLimit = (player: StrikePlayer, kickAt: number) => player.total >= kickAt;

export function topReasons(players: StrikePlayer[], count: number) {
    const tally = new Map<string, number>();
    for (const entry of players.flatMap((p) => p.entries)) {
        if (entry.points > 0) tally.set(entry.reason, (tally.get(entry.reason) ?? 0) + 1);
    }
    return [...tally].sort((a, b) => b[1] - a[1]).slice(0, count);
}

const ordinal = (n: number) => `${n}${n % 10 === 1 && n !== 11 ? "st" : n % 10 === 2 && n !== 12 ? "nd" : n % 10 === 3 && n !== 13 ? "rd" : "th"}`;

export function relief({ reduceDays, resetMonths }: Pick<Strikes, "reduceDays" | "resetMonths">) {
    const lines: string[] = [];
    if (reduceDays.length) {
        const days = reduceDays.toSorted((a, b) => a - b).map(ordinal);
        lines.push(`1 strike comes off on the ${days.join(" and ")} of every month.`);
    }
    if (resetMonths)
        lines.push(resetMonths === 1 ? "Everyone goes back to zero every month." : `Everyone goes back to zero every ${resetMonths} months.`);
    return lines;
}

export function rulesByPoints(rules: Strikes["rules"]) {
    const groups = new Map<number, string[]>();
    for (const { label, points } of rules) groups.set(points, [...(groups.get(points) ?? []), label]);
    return [...groups].sort(([a], [b]) => (a < 0 ? 100 - a : a) - (b < 0 ? 100 - b : b));
}
