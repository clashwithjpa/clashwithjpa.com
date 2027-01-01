import { cocClient, isFinal, reportCocError } from "@/lib/coc";
import { fetchEach } from "@/lib/coc/players";
import { getCwlMembers, getCwlRoster, hasPassed, isSeasonGroup } from "@/lib/cwl/roster";
import { hasStarted, rankGroup } from "@/lib/cwl/standings";
import { getPlacedAccounts, resolveSeason } from "@/lib/db/functions";
import { gameTag, type APIWarClan } from "@repo/clashofclans-api";

const CLANS_AT_ONCE = 4;

type Season = NonNullable<Awaited<ReturnType<typeof resolveSeason>>>;

async function getStanding(clanTag: string, league: string, season: Season) {
    const group = await cocClient.getCWLGroup(clanTag);
    if (!group.clans || !(await isSeasonGroup(season, group.season))) return null;

    const tag = gameTag(clanTag);
    let day = 0;
    let ended = 0;
    let missed = 0;
    const rounds = await Promise.all(
        group.rounds.map((round) => Promise.all(round.warTags.filter((t) => t && t !== "#0").map((t) => cocClient.getCWLWar(t)))),
    );
    for (const [index, wars] of rounds.entries()) {
        for (const war of wars.filter(hasStarted)) {
            const side = [war.clan, war.opponent].find((s) => gameTag(s.tag) === tag);
            if (!side) continue;
            day = Math.max(day, index + 1);
            if (war.state !== "warEnded") continue;
            ended++;
            missed += side.members.filter((m) => !m.attacks?.length).length;
        }
    }
    const scoreOf = ({ tag, stars, destructionPercentage }: APIWarClan) => ({ tag, stars, destruction: destructionPercentage });
    const ranked = rankGroup(
        group.clans.map((c) => c.tag),
        rounds.flat().map((war) => ({ state: war.state, sides: [scoreOf(war.clan), scoreOf(war.opponent)] })),
        league,
    );
    const own = ranked.find((row) => row.tag === tag);
    if (!own || !day) return null;
    const { place, stars, zone } = own;
    return { day, days: group.rounds.length, over: ended === group.rounds.length, place, stars, missed, zone } as const;
}

export async function getCwlProgress() {
    const season = await resolveSeason();
    if (!season) return { seasonId: null, clans: [] };

    const passed = await hasPassed(season);
    const placed = Map.groupBy(await getPlacedAccounts(season.id), (row) => row.clan.tag);
    const clans = await fetchEach(
        [...placed],
        async ([tag, rows]) => {
            const [roster, war] = await Promise.all([
                (passed ? getCwlRoster(tag, season).then((saved) => saved && { started: true, ...saved }) : getCwlMembers(tag, season)).catch(
                    (error) => {
                        reportCocError(error);
                        return undefined;
                    },
                ),
                getStanding(tag, rows[0]!.clan.league, season).catch((error) => {
                    if (!isFinal(error)) reportCocError(error);
                    return null;
                }),
            ]);
            const members = roster && new Set(roster.members.map((m) => m.tag));
            const joined = members && rows.filter((row) => members.has(row.account.tag)).length;
            const extra = members && members.difference(new Set(rows.map((row) => row.account.tag))).size;
            return { tag, started: roster?.started ?? false, lost: roster === null, joined: joined ?? null, extra: extra ?? null, war };
        },
        CLANS_AT_ONCE,
    );
    return { seasonId: season.id, clans };
}
