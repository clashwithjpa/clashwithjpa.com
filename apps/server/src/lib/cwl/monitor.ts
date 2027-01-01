import { cocClient, isFinal, reportCocError } from "@/lib/coc";
import { parseCocTime } from "@/lib/coc/war-log";
import { isSeasonGroup, seasonMonth } from "@/lib/cwl/roster";
import { hasStarted, leadOf, rankGroup } from "@/lib/cwl/standings";
import { db } from "@/lib/db";
import { resolveSeason } from "@/lib/db/functions";
import { cwlApplicationTable, cwlClanInfoTable, cwlSeasonTable } from "@/lib/db/schema";
import { redis } from "@/lib/redis";
import { gameTag, type APIClanWar, type APIWarClan } from "@repo/clashofclans-api";
import * as Sentry from "@sentry/node";
import { asc, eq } from "drizzle-orm";

const KEY = "cwl:monitor";
const KEEP_SECONDS = 45 * 24 * 60 * 60;
const FRESH_MS = 60_000;
// Older than this, visitors wait for the new answer.
const TOO_OLD_MS = 10 * 60_000;

type Fighter = { tag: string; name: string; townHall: number; position: number; attack: { stars: number; destruction: number } | null };
type Side = {
    tag: string;
    name: string;
    badge: string;
    stars: number;
    destruction: number;
    attacks: number;
    townHalls: { level: number; count: number }[];
};
type War = { state: string; startTime: string; endTime: string; size: number; sides: [Side, Side]; lineups: Record<string, Fighter[]> };
type Group = { clans: { tag: string; name: string; badge: string }[]; rounds: string[][] };
type Clan = { tag: string; name: string; badge: string | null; league: string; group: Group | null; failed: boolean };
type Snapshot = { season: { id: number; name: string } | null; at: number; clans: Clan[]; wars: Record<string, War> };

const client = cocClient.at("live");

/** Not the current season, since staff open the next one while this month's CWL still matters. */
async function monitoredSeason() {
    const month = new Date().toISOString().slice(0, 7);
    const seasons = await db.select().from(cwlSeasonTable).orderBy(asc(cwlSeasonTable.id));
    const ofMonth = seasons.filter((season) => seasonMonth(season) === month);
    return ofMonth.findLast((season) => season.gameSeason) ?? ofMonth[0] ?? (await resolveSeason());
}

function toSide(clan: APIWarClan): Side {
    const counts = new Map<number, number>();
    for (const { townhallLevel } of clan.members) counts.set(townhallLevel, (counts.get(townhallLevel) ?? 0) + 1);
    return {
        tag: gameTag(clan.tag),
        name: clan.name,
        badge: clan.badgeUrls.medium,
        stars: clan.stars,
        destruction: clan.destructionPercentage,
        attacks: clan.attacks,
        townHalls: [...counts].map(([level, count]) => ({ level, count })).sort((a, b) => b.level - a.level),
    };
}

const toLineup = (clan: APIWarClan): Fighter[] =>
    clan.members
        .toSorted((a, b) => a.mapPosition - b.mapPosition)
        .map(({ tag, name, townhallLevel, attacks }, i) => {
            const attack = attacks?.[0];
            return {
                tag: gameTag(tag),
                name,
                townHall: townhallLevel,
                position: i + 1,
                attack: attack ? { stars: attack.stars, destruction: attack.destructionPercentage } : null,
            };
        });

const toWar = (war: APIClanWar, ours: Set<string>): War => ({
    state: war.state,
    startTime: parseCocTime(war.startTime).toISOString(),
    endTime: parseCocTime(war.endTime).toISOString(),
    size: war.teamSize,
    sides: [toSide(war.clan), toSide(war.opponent)],
    lineups: Object.fromEntries(
        [war.clan, war.opponent].filter(({ tag }) => ours.has(gameTag(tag))).map((side) => [gameTag(side.tag), toLineup(side)]),
    ),
});

async function build(saved: Snapshot | null): Promise<Snapshot> {
    const season = await monitoredSeason();
    if (!season) return { season: null, at: Date.now(), clans: [], wars: {} };
    const before = saved?.season?.id === season.id ? saved : null;

    const rows = await db
        .selectDistinct({
            tag: cwlClanInfoTable.cocClanTag,
            name: cwlClanInfoTable.cocClanName,
            badge: cwlClanInfoTable.cocClanBadge,
            league: cwlClanInfoTable.cocClanLeague,
        })
        .from(cwlApplicationTable)
        .innerJoin(cwlClanInfoTable, eq(cwlClanInfoTable.cocClanTag, cwlApplicationTable.assignedTo))
        .where(eq(cwlApplicationTable.seasonId, season.id));
    const ours = new Set(rows.map((row) => gameTag(row.tag)));
    const wars: Snapshot["wars"] = {};
    let answered = false;

    const keepWar = async (warTag: string) => {
        const known = before?.wars[warTag];
        if (known) wars[warTag] = known;
        if (known?.state === "warEnded" && known.sides.every(({ tag }) => !ours.has(tag) || known.lineups[tag])) return;
        try {
            const war = await client.getCWLWar(warTag);
            if (war.state !== "notInWar") wars[warTag] = toWar(war, ours);
        } catch (error) {
            reportCocError(error);
        }
    };

    const clans = await Promise.all(
        rows.map(async (row): Promise<Clan> => {
            const tag = gameTag(row.tag);
            const known = before?.clans.find((clan) => clan.tag === tag);
            let group = known?.group ?? null;
            let failed = false;
            try {
                const fresh = await client.getCWLGroup(tag);
                answered = true;
                if (fresh.clans && (await isSeasonGroup(season, fresh.season)))
                    group = {
                        clans: fresh.clans.map((clan) => ({ tag: gameTag(clan.tag), name: clan.name, badge: clan.badgeUrls.medium })),
                        rounds: fresh.rounds.map((round) => round.warTags.filter((warTag) => warTag && warTag !== "#0")),
                    };
            } catch (error) {
                if (isFinal(error)) answered = true;
                else {
                    reportCocError(error);
                    failed = true;
                }
            }
            await Promise.all((group?.rounds ?? []).flat().map(keepWar));
            // The clan's league changes as soon as CWL ends.
            const league = known?.group ? known.league : row.league;
            return { ...row, tag, league, group, failed: failed && !group };
        }),
    );
    return { season: { id: season.id, name: season.name }, at: answered || !before ? Date.now() : before.at, clans, wars };
}

let snapshot: Snapshot | null = null;
let triedAt = 0;
let running: Promise<void> | null = null;

async function refresh() {
    triedAt = Date.now();
    snapshot = await build(snapshot);
    await redis.set(KEY, JSON.stringify(snapshot), "EX", KEEP_SECONDS).catch(() => {});
}

async function current(): Promise<Snapshot> {
    snapshot ??= await redis
        .get(KEY)
        .then((saved) => saved && (JSON.parse(saved) as Snapshot))
        .catch(() => null)
        .then((saved) => snapshot ?? (saved || null));
    if (Date.now() - Math.max(triedAt, snapshot?.at ?? 0) > FRESH_MS) running ??= refresh().finally(() => (running = null));
    if (running) {
        if (!snapshot || Date.now() - snapshot.at > TOO_OLD_MS) await running;
        else running.catch((error) => Sentry.captureException(error));
    }
    return snapshot!;
}

function ownWar(war: War, tag: string) {
    const flipped = war.sides[1].tag === tag;
    const lead = flipped ? -leadOf(war.sides) : leadOf(war.sides);
    const { state, startTime, endTime, size } = war;
    return {
        state,
        startTime,
        endTime,
        size,
        clan: war.sides[flipped ? 1 : 0],
        opponent: war.sides[flipped ? 0 : 1],
        result: state !== "warEnded" ? null : lead > 0 ? "win" : lead < 0 ? "lose" : "tie",
    } as const;
}

function describe({ wars }: Snapshot, { group, failed, ...clan }: Clan) {
    const rounds = (group?.rounds ?? []).map((round) => round.flatMap((warTag) => wars[warTag] ?? []));
    const own = rounds.map((round) => round.find((war) => war.sides.some((side) => side.tag === clan.tag)) ?? null);
    const days = own.map((war) => war && ownWar(war, clan.tag));

    const over = days.length > 0 && days.every((war) => war?.state === "warEnded");
    const at = (state: string) => days.findIndex((war) => war?.state === state);
    const index = over ? days.length - 1 : at("inWar") >= 0 ? at("inWar") : at("preparation");
    const status = over ? "ended" : index >= 0 ? (days[index]!.state as "inWar" | "preparation") : group ? "waiting" : failed ? "unknown" : "idle";

    const started = rounds.flat().some(hasStarted);
    const standings = group
        ? rankGroup(
              group.clans.map(({ tag }) => tag),
              rounds.flat(),
              clan.league,
          ).map(({ place, zone, ...row }) => {
              const { name, badge } = group.clans.find(({ tag }) => tag === row.tag)!;
              return { ...row, name, badge, place: started ? place : null, zone: started ? zone : null };
          })
        : [];
    const { place, stars, zone } = standings.find(({ tag }) => tag === clan.tag) ?? { place: null, stars: 0, zone: null };
    return {
        summary: { ...clan, status, day: index >= 0 ? index + 1 : null, days, place, stars, zone, groupSize: standings.length },
        standings,
        lineups: own.map((war) => war?.lineups[clan.tag] ?? []),
    } as const;
}

const headOf = ({ season, at }: Snapshot) => ({ season: season?.name ?? null, checkedAt: new Date(at).toISOString() });

export async function getCwlMonitor() {
    const saved = await current();
    return { ...headOf(saved), clans: saved.clans.map((clan) => describe(saved, clan).summary) };
}

export async function getCwlMonitorClan(tag: string) {
    const saved = await current();
    const clan = saved.clans.find((c) => c.tag === gameTag(tag));
    if (!clan) return null;
    const { summary, standings, lineups } = describe(saved, clan);
    return { ...headOf(saved), clan: { ...summary, standings, lineups } };
}
