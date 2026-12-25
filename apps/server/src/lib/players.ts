import { cocClient, isFinal, reportCocError } from "@/lib/coc";
import { db } from "@/lib/db";
import { clanInfoTable, cocAccountTable, cwlClanInfoTable } from "@/lib/db/schema";
import { flush, keepPlayer } from "@/lib/sync/store";
import { gameTag, type APIClan } from "@repo/clashofclans-api";
import { and, eq, inArray, sql } from "drizzle-orm";

const AT_ONCE = 8;
const GIVE_UP_AFTER = 5;

/** Skips the ones that fail. Throws once the game itself seems to be down. */
export async function fetchEach<I, T>(items: I[], fetch: (item: I) => Promise<T>, atOnce = AT_ONCE) {
    const found: T[] = [];
    let next = 0;
    let failures = 0;
    let last: unknown;
    const worker = async () => {
        while (next < items.length && failures < GIVE_UP_AFTER) {
            const item = items[next++]!;
            try {
                found.push(await fetch(item));
                failures = 0;
            } catch (error) {
                reportCocError(error);
                if (isFinal(error)) continue;
                last = error;
                failures++;
            }
        }
    };
    await Promise.all(Array.from({ length: Math.min(atOnce, items.length) }, worker));
    if (failures >= GIVE_UP_AFTER) throw last;
    return found;
}

/** The exact tag first, since a member can have both spellings linked. */
export const findAccount = <T extends { cocAccountTag: string }>(accounts: T[], tag: string) =>
    accounts.find((a) => a.cocAccountTag === gameTag(tag)) ?? accounts.find((a) => gameTag(a.cocAccountTag) === gameTag(tag));

export async function refreshPlayers(tags: string[], client = cocClient) {
    const unknown: string[] = [];
    const players = await fetchEach(tags, (tag) =>
        client.getPlayer(tag).catch((error) => {
            if (isFinal(error)) unknown.push(tag);
            throw error;
        }),
    );
    players.forEach(keepPlayer);
    await flush();
    if (unknown.length) await db.update(cocAccountTable).set({ seenAt: new Date() }).where(inArray(cocAccountTable.cocAccountTag, unknown));
}

const badgeOf = (clan: APIClan) => clan.badgeUrls?.medium ?? null;

export async function saveClanBadge(clan: APIClan) {
    const badge = badgeOf(clan);
    if (!badge) return;
    await db
        .update(clanInfoTable)
        .set({ cocClanBadge: badge })
        .where(and(eq(clanInfoTable.cocClanTag, clan.tag), sql`${clanInfoTable.cocClanBadge} is distinct from ${badge}`));
}

export function cwlClanValues(clan: APIClan) {
    const leader = clan.memberList.find((m) => m.role === "leader");
    return {
        cocClanName: clan.name,
        cocClanLeague: clan.warLeague?.name ?? "Unranked",
        cocClanLeader: leader?.name ?? "Unknown",
        cocClanLeaderTag: leader?.tag ?? null,
        cocClanLeaderTownHall: leader?.townHallLevel ?? null,
        cocClanBadge: badgeOf(clan),
    } satisfies Partial<typeof cwlClanInfoTable.$inferInsert>;
}
