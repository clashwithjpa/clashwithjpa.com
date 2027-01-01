import { cocSync, isFinal } from "@/lib/coc";
import { cwlClanValues, fetchEach, refreshPlayers, saveClanBadge } from "@/lib/coc/players";
import { pollWars } from "@/lib/coc/war-log";
import { cwlPingTick } from "@/lib/cwl/ping";
import { db } from "@/lib/db";
import { clanInfoTable, cocAccountTable, cwlApplicationTable, cwlClanInfoTable } from "@/lib/db/schema";
import { DiscordRateLimitError, refreshGuildMembers } from "@/lib/discord";
import { getCachedSettings } from "@/lib/settings-cache";
import { applyReductions } from "@/lib/strikes/ledger";
import { forgetOldStats, trackClan } from "@/lib/strikes/tracker";
import * as Sentry from "@sentry/node";
import { Util } from "clashofclans.js";
import { and, eq, isNull, lt, notInArray, or, sql } from "drizzle-orm";
import { done, due, every, stopTimers } from "./engine";
import { flush } from "./store";

const SECOND = 1000;
const MINUTE = 60 * SECOND;
const HOUR = 60 * MINUTE;

const ROSTER_MS = 5 * MINUTE;
// Attack wins and Clan Games are only on the player, so they cost a request per member.
const LIFETIME_MS = 30 * MINUTE;
const CWL_CLAN_MS = 6 * HOUR;
const ACCOUNT_MS = 2 * HOUR;
const DISCORD_MEMBERS_MS = 10 * MINUTE;
const FAILED_MS = 10 * MINUTE;
const BATCH = 50;

const familyTags = async () => (await db.select({ tag: clanInfoTable.cocClanTag }).from(clanInfoTable)).map((c) => c.tag);

async function syncClans() {
    const sync = async (tag: string) => {
        const now = new Date();
        try {
            const clan = await cocSync.getClan(tag);
            await saveClanBadge(clan);
            const season = `${Util.getLeagueSeason(now).id}:${tag}`;
            const [stale] = await due("lifetime", [season]);
            const members = stale ? await fetchEach(clan.memberList, (m) => cocSync.getPlayer(m.tag)) : [];
            await trackClan(tag, clan.memberList, members, now);
            if (stale) await done("lifetime", season, LIFETIME_MS);
        } catch (error) {
            if (!isFinal(error)) throw error;
        }
        await done("clan", tag, ROSTER_MS);
    };
    await fetchEach(await due("clan", await familyTags()), sync, 2);
}

async function syncCwlClans() {
    const clans = await db.select({ tag: cwlClanInfoTable.cocClanTag }).from(cwlClanInfoTable);
    const stale = await due(
        "cwl-clan",
        clans.map((c) => c.tag),
    );
    await fetchEach(stale, async (tag) => {
        try {
            const clan = await cocSync.getClan(tag);
            await db.update(cwlClanInfoTable).set(cwlClanValues(clan)).where(eq(cwlClanInfoTable.cocClanTag, tag));
        } catch (error) {
            if (!isFinal(error)) throw error;
        }
        await done("cwl-clan", tag, CWL_CLAN_MS);
    });
}

const failedUntil = new Map<string, number>();

async function syncAccounts() {
    for (;;) {
        const now = Date.now();
        for (const [tag, until] of failedUntil) if (until <= now) failedUntil.delete(tag);
        const accounts = await db
            .select({ tag: cocAccountTable.cocAccountTag })
            .from(cocAccountTable)
            .where(
                and(
                    or(isNull(cocAccountTable.seenAt), lt(cocAccountTable.seenAt, new Date(now - ACCOUNT_MS))),
                    failedUntil.size ? notInArray(cocAccountTable.cocAccountTag, [...failedUntil.keys()]) : undefined,
                ),
            )
            .orderBy(
                sql`${cocAccountTable.seenAt} nulls first`,
                sql`(select max(${cwlApplicationTable.seasonId}) from ${cwlApplicationTable} where ${cwlApplicationTable.cocAccountTag} = ${cocAccountTable.cocAccountTag}) desc nulls last`,
            )
            .limit(BATCH);
        if (!accounts.length) return;
        const tags = accounts.map((a) => a.tag);
        for (const tag of tags) failedUntil.set(tag, now + FAILED_MS);
        await refreshPlayers(tags, cocSync);
    }
}

async function keepBooks() {
    const now = new Date();
    for (const tag of await familyTags())
        await applyReductions(tag, now).catch((error) => Sentry.captureException(error, { extra: { clanTag: tag } }));
    await forgetOldStats(now);
}

async function syncDiscordMembers() {
    const guildId = (await getCachedSettings())?.guildId;
    if (!guildId || !(await due("discord-members", [guildId])).length) return;
    try {
        await refreshGuildMembers();
    } catch (error) {
        if (error instanceof DiscordRateLimitError) return;
        throw error;
    }
    await done("discord-members", guildId, DISCORD_MEMBERS_MS);
}

let started = false;

export function startSync() {
    if (started) return;
    started = true;
    every("wars", 30 * SECOND, pollWars);
    every("cwl-ping", MINUTE, cwlPingTick);
    every("clans", MINUTE, syncClans);
    every("cwl-clans", MINUTE, syncCwlClans);
    every("accounts", MINUTE, syncAccounts);
    every("discord-members", MINUTE, syncDiscordMembers);
    every("books", 30 * MINUTE, keepBooks);
}

export async function stopSync() {
    stopTimers();
    await flush();
}
