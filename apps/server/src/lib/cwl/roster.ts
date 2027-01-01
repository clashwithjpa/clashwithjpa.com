import { isDeepStrictEqual } from "node:util";
import { cocClient, isFinal, reportCocError } from "@/lib/coc";
import { db } from "@/lib/db";
import { cwlRosterTable, cwlSeasonTable, type CwlDay } from "@/lib/db/schema";
import { gameTag } from "@repo/clashofclans-api";
import { and, asc, desc, eq, isNull, ne } from "drizzle-orm";

type Season = { id: number; month: string; year: number };
type Saved = Pick<typeof cwlRosterTable.$inferSelect, "members" | "days">;

export function seasonMonth({ month, year }: Season) {
    const date = new Date(`${month} 1, ${year} UTC`);
    return Number.isNaN(date.getTime()) ? null : date.toISOString().slice(0, 7);
}

// A CWL runs for 8 days, so dates closer than this are the same one.
const SAME_CWL_MS = 8 * 24 * 60 * 60 * 1000;

/** Of two seasons in one month, the older one gets the month's first CWL. */
export async function isSeasonGroup(season: Season, played: string | undefined): Promise<boolean> {
    const month = seasonMonth(season);
    // Until the new sign-up starts the game still answers with the last group.
    if (!played || !month || !played.startsWith(month)) return false;
    const seasons = await db
        .select({ id: cwlSeasonTable.id, gameSeason: cwlSeasonTable.gameSeason })
        .from(cwlSeasonTable)
        .where(and(eq(cwlSeasonTable.month, season.month), eq(cwlSeasonTable.year, season.year)))
        .orderBy(asc(cwlSeasonTable.id));
    const known = seasons.find((s) => s.gameSeason && Math.abs(Date.parse(s.gameSeason) - Date.parse(played)) < SAME_CWL_MS);
    if (known) return known.id === season.id;
    const next = seasons.find((s) => !s.gameSeason);
    if (!next) return false;
    await db
        .update(cwlSeasonTable)
        .set({ gameSeason: played })
        .where(and(eq(cwlSeasonTable.id, next.id), isNull(cwlSeasonTable.gameSeason)));
    return next.id === season.id;
}

/** Too late for a clan to still start this one. */
export async function hasPassed(season: Season) {
    const [row] = await db.select({ gameSeason: cwlSeasonTable.gameSeason }).from(cwlSeasonTable).where(eq(cwlSeasonTable.id, season.id));
    if (row?.gameSeason) return Date.now() - Date.parse(row.gameSeason) > SAME_CWL_MS;
    const month = seasonMonth(season);
    return month !== null && month < new Date().toISOString().slice(0, 7);
}

export const isFinished = ({ days }: Saved) => days.length > 0 && days.every((day) => day?.state === "warEnded");

async function readDay(clanTag: string, warTags: string[], client: typeof cocClient): Promise<CwlDay | null> {
    for (const warTag of warTags) {
        const war = await client.getCWLWar(warTag);
        const side = [war.clan, war.opponent].find((s) => gameTag(s.tag) === clanTag);
        if (!side || war.state === "notInWar") continue;
        const lineup = side.members.map(({ tag, attacks }) => {
            const attack = attacks?.[0];
            return [gameTag(tag), attack ? { stars: attack.stars, destruction: attack.destructionPercentage } : null] as const;
        });
        return { warTag, state: war.state, lineup: Object.fromEntries(lineup) };
    }
    return null;
}

/** Null until the clan has signed up. */
export async function getCwlRoster(tag: string, season: Season, client = cocClient): Promise<Saved | null> {
    const clanTag = gameTag(tag);
    const key = and(eq(cwlRosterTable.seasonId, season.id), eq(cwlRosterTable.clanTag, clanTag));
    const [saved] = await db.select({ members: cwlRosterTable.members, days: cwlRosterTable.days }).from(cwlRosterTable).where(key);
    if (saved && isFinished(saved)) return saved;

    try {
        const group = await client.getCWLGroup(clanTag);
        if (!group.clans || !(await isSeasonGroup(season, group.season))) return saved ?? null;
        const own = group.clans.find((clan) => gameTag(clan.tag) === clanTag);
        if (!own?.members.length) return saved ?? null;

        const days = await Promise.all(
            group.rounds.map(async (round, i) => {
                const known = saved?.days[i] ?? null;
                if (known?.state === "warEnded") return known;
                const warTags = known ? [known.warTag] : round.warTags.filter((t) => t && t !== "#0");
                return readDay(clanTag, warTags, client).catch((error) => {
                    reportCocError(error);
                    return known;
                });
            }),
        );
        const members = own.members.map((m) => ({ tag: gameTag(m.tag), name: m.name, townHall: m.townHallLevel }));
        const fresh = { members, days };
        if (!saved || !isDeepStrictEqual(saved, fresh))
            await db
                .insert(cwlRosterTable)
                .values({ seasonId: season.id, clanTag, ...fresh })
                .onConflictDoUpdate({ target: [cwlRosterTable.seasonId, cwlRosterTable.clanTag], set: { ...fresh, updatedAt: new Date() } });
        return fresh;
    } catch (error) {
        if (saved) return saved;
        if (isFinal(error)) return null;
        throw error;
    }
}

export async function getCwlMembers(tag: string, season: Season) {
    const roster = await getCwlRoster(tag, season);
    if (roster) return { started: true, ...roster };
    const { memberList } = await cocClient.getClan(tag);
    return { started: false, days: [], members: memberList.map((m) => ({ tag: gameTag(m.tag), name: m.name, townHall: m.townHallLevel })) };
}

export const otherSeasons = (tag: string, seasonId: number) =>
    db
        .select({ id: cwlSeasonTable.id, name: cwlSeasonTable.name })
        .from(cwlRosterTable)
        .innerJoin(cwlSeasonTable, eq(cwlSeasonTable.id, cwlRosterTable.seasonId))
        .where(and(eq(cwlRosterTable.clanTag, gameTag(tag)), ne(cwlRosterTable.seasonId, seasonId)))
        .orderBy(desc(cwlSeasonTable.id));
