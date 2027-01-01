import { setTimeout } from "node:timers/promises";
import { refreshPlayers } from "@/lib/coc/players";
import { db } from "@/lib/db";
import { getDiscordAccountId, resolveSeason } from "@/lib/db/functions";
import { clanGamesStatTable, cocAccountTable, cwlApplicationTable } from "@/lib/db/schema";
import { addStrikes, strikesOf } from "@/lib/strikes/ledger";
import { gamesMonth } from "@/lib/strikes/tracker";
import { gameTag } from "@repo/clashofclans-api";
import * as Sentry from "@sentry/node";
import { and, asc, desc, eq, inArray, sql } from "drizzle-orm";

const REFRESH_WAIT_MS = 5000;

const accountsOf = (discordId: string) =>
    db
        .select()
        .from(cocAccountTable)
        .where(eq(cocAccountTable.discordUserId, discordId))
        .orderBy(desc(cocAccountTable.townHall), asc(cocAccountTable.id));

async function checkedAccounts(discordId: string) {
    const accounts = await accountsOf(discordId);
    const unseen = accounts.filter((a) => !a.seenAt).map((a) => a.cocAccountTag);
    if (!unseen.length) return accounts;
    const refresh = refreshPlayers(unseen).catch((error) => void Sentry.captureException(error));
    await Promise.race([refresh, setTimeout(REFRESH_WAIT_MS)]);
    return accountsOf(discordId);
}

export async function getUserOverview(userId: string) {
    const discordId = await getDiscordAccountId(userId);
    const [accounts, season, strikes] = await Promise.all([
        discordId ? checkedAccounts(discordId) : [],
        resolveSeason(),
        strikesOf(discordId ? [discordId] : []),
    ]);
    const tags = accounts.map((a) => gameTag(a.cocAccountTag));
    const [[cwl], [games]] = await Promise.all([
        season
            ? db
                  .select({
                      applied: sql<number>`count(*)::int`,
                      placed: sql<number>`count(${cwlApplicationTable.assignedTo})::int`,
                  })
                  .from(cwlApplicationTable)
                  .where(and(eq(cwlApplicationTable.seasonId, season.id), eq(cwlApplicationTable.discordUserId, discordId ?? "")))
            : [],
        db
            .select({ points: sql<number | null>`sum(${clanGamesStatTable.endPoints} - ${clanGamesStatTable.startPoints})::int` })
            .from(clanGamesStatTable)
            .where(and(eq(clanGamesStatTable.month, gamesMonth(new Date())), inArray(clanGamesStatTable.playerTag, tags))),
    ]);
    const strikesByTag = Map.groupBy(strikes, (s) => s.playerTag);
    return {
        accounts: accounts.map((a) => {
            const clanName = a.clanName ?? (a.seenAt ? null : a.currentClan);
            return {
                id: a.id,
                cocAccountTag: a.cocAccountTag,
                name: a.playerName,
                townHall: a.townHall,
                warWeight: a.warWeight,
                isExternal: a.isExternal,
                clan: clanName ? { name: clanName, badge: a.clanBadge, role: a.clanRole } : null,
                seen: !!a.seenAt,
                strikes: addStrikes(strikesByTag.get(gameTag(a.cocAccountTag)) ?? []).total,
            };
        }),
        strikes: addStrikes(strikes),
        cwl: season && cwl ? { season: season.name, ...cwl } : null,
        clanGames: games?.points ?? null,
    };
}
