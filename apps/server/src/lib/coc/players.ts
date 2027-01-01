import { cocClient, isFinal, reportCocError } from "@/lib/coc";
import { db } from "@/lib/db";
import { cocAccountTable } from "@/lib/db/schema";
import { flush, keepPlayer } from "@/lib/sync/store";
import { gameTag } from "@repo/clashofclans-api";
import { inArray } from "drizzle-orm";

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
    if (unknown.length)
        await db.update(cocAccountTable).set({ seenAt: new Date(), levelsAt: new Date() }).where(inArray(cocAccountTable.cocAccountTag, unknown));
}
