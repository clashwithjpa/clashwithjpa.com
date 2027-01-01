import { gameTag } from "@repo/clashofclans-api";

const WIN_STARS = 10;
const GROUP_SIZE = 8;
const LEAGUES = ["Bronze", "Silver", "Gold", "Crystal", "Master", "Champion", "Titan"];
const DIVISIONS = ["III", "II", "I"];

type Side = { tag: string; stars: number; destruction: number };
export type StandingWar = { state: string; sides: readonly [Side, Side] };
export type Standing = { tag: string; place: number; stars: number; destruction: number; zone: "up" | "down" | null };

/** Rules from April 2026: https://clash-of-clans.1337wiki.com/clan-war-leagues/ */
function movers(league: string): [up: number, down: number] {
    if (/^legend/i.test(league)) return [0, 2];
    const [, name, division] = /^(\w+) League (I{1,3})$/.exec(league) ?? [];
    const tier = LEAGUES.indexOf(name ?? "");
    if (tier < 0) return [0, 0];
    const rank = tier * 3 + DIVISIONS.indexOf(division!);
    if (rank === 0) return [3, 0];
    if (rank <= 2) return [3, 1];
    if (rank === 3) return [2, 1];
    return rank < LEAGUES.indexOf("Master") * 3 + 2 ? [2, 2] : [1, 2];
}

/** Above 0 when the first side leads. */
export const leadOf = ([a, b]: StandingWar["sides"]) => a.stars - b.stars || a.destruction - b.destruction;

export const hasStarted = ({ state }: { state: string }) => state === "inWar" || state === "warEnded";

export function rankGroup(tags: string[], wars: StandingWar[], league: string): Standing[] {
    const totals = new Map(tags.map((tag) => [gameTag(tag), { stars: 0, destruction: 0 }]));
    for (const { state, sides } of wars.filter(hasStarted)) {
        const lead = leadOf(sides);
        sides.forEach((side, i) => {
            const total = totals.get(gameTag(side.tag));
            if (!total) return;
            const won = state === "warEnded" && (i ? lead < 0 : lead > 0);
            total.stars += side.stars + (won ? WIN_STARS : 0);
            total.destruction += side.destruction;
        });
    }
    const [up, down] = movers(league);
    const all = [...totals].map(([tag, total]) => ({ tag, ...total }));
    return all
        .map((own) => {
            const place = 1 + all.filter((t) => t.stars > own.stars || (t.stars === own.stars && t.destruction > own.destruction)).length;
            const zone = place <= up ? "up" : all.length === GROUP_SIZE && place > GROUP_SIZE - down ? "down" : null;
            return { ...own, place, zone } as const;
        })
        .sort((a, b) => a.place - b.place);
}
