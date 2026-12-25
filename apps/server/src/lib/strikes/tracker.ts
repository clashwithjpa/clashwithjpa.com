import { db } from "@/lib/db";
import { clanGamesStatTable, clanSeasonStatTable } from "@/lib/db/schema";
import type { APIClanMember, APIPlayer } from "@repo/clashofclans-api";
import { Util } from "clashofclans.js";
import { lt, sql } from "drizzle-orm";

// Stated in the privacy policy, change both together.
const KEEP_DAYS = 120;
const DAY_MS = 86400_000;

export const gamesMonth = (at: Date) => at.toISOString().slice(0, 7);

export async function trackClan(clanTag: string, memberList: APIClanMember[], players: APIPlayer[], now: Date) {
    if (!memberList.length) return;
    const seasonId = Util.getLeagueSeason(now).id;
    const value = (player: APIPlayer, name: string) => player.achievements.find((a) => a.name === name)?.value ?? null;
    const lifetime = new Map(players.map((p) => [p.tag, { wins: value(p, "Conqueror"), games: value(p, "Games Champion") }]));

    const excluded = (column: string) => sql.raw(`excluded.${column}`);
    await db
        .insert(clanSeasonStatTable)
        .values(
            memberList.map((m) => {
                const wins = lifetime.get(m.tag)?.wins ?? null;
                return {
                    clanTag,
                    seasonId,
                    playerTag: m.tag,
                    playerName: m.name,
                    townHall: m.townHallLevel,
                    donated: m.donations,
                    received: m.donationsReceived,
                    winsStart: wins,
                    winsEnd: wins,
                    firstSeenAt: now,
                    updatedAt: now,
                };
            }),
        )
        .onConflictDoUpdate({
            target: [clanSeasonStatTable.clanTag, clanSeasonStatTable.seasonId, clanSeasonStatTable.playerTag],
            set: {
                playerName: excluded("player_name"),
                townHall: excluded("town_hall"),
                donated: excluded("donated"),
                received: excluded("received"),
                winsStart: sql`coalesce(${clanSeasonStatTable.winsStart}, excluded.wins_start)`,
                winsEnd: sql`coalesce(excluded.wins_end, ${clanSeasonStatTable.winsEnd})`,
                updatedAt: now,
            },
        });

    const games = [...lifetime].flatMap(([playerTag, { games }]) => (games === null ? [] : [{ playerTag, games }]));
    if (!games.length) return;
    await db
        .insert(clanGamesStatTable)
        .values(
            games.map(({ playerTag, games }) => ({
                month: gamesMonth(now),
                playerTag,
                startPoints: games,
                endPoints: games,
                firstSeenAt: now,
                updatedAt: now,
            })),
        )
        .onConflictDoUpdate({
            target: [clanGamesStatTable.month, clanGamesStatTable.playerTag],
            set: { endPoints: excluded("end_points"), updatedAt: now },
        });
}

export async function forgetOldStats(now: Date) {
    const old = new Date(now.getTime() - KEEP_DAYS * DAY_MS);
    await db.delete(clanSeasonStatTable).where(lt(clanSeasonStatTable.updatedAt, old));
    await db.delete(clanGamesStatTable).where(lt(clanGamesStatTable.updatedAt, old));
}
