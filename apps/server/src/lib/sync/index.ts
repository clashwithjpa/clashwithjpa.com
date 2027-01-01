import { cocSync, isFinal } from "@/lib/coc";
import { fetchEach, refreshPlayers } from "@/lib/coc/players";
import { pollWars } from "@/lib/coc/war-log";
import { updateWarWeights } from "@/lib/coc/war-weight";
import { cwlPingTick } from "@/lib/cwl/ping";
import { getCwlRoster, isFinished } from "@/lib/cwl/roster";
import { db } from "@/lib/db";
import { resolveSeason } from "@/lib/db/functions";
import { clanInfoTable, cocAccountTable, cwlApplicationTable, cwlClanInfoTable } from "@/lib/db/schema";
import { DiscordRateLimitError, refreshGuildMembers } from "@/lib/discord";
import { getCachedSettings } from "@/lib/settings-cache";
import { applyReductions } from "@/lib/strikes/ledger";
import { forgetOldStats, trackClan } from "@/lib/strikes/tracker";
import * as Sentry from "@sentry/node";
import { Util } from "clashofclans.js";
import { and, eq, isNotNull, isNull, lt, notInArray, or, sql } from "drizzle-orm";
import { done, due, every, nextDue, report, stopTimers } from "./engine";
import { purgeExpiredData } from "./retention";
import { flush } from "./store";

const SECOND = 1000;
const MINUTE = 60 * SECOND;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

const ROSTER_MS = 5 * MINUTE;
// Attack wins and Clan Games are only on the player, so they cost a request per member.
const LIFETIME_MS = 30 * MINUTE;
const CWL_CLAN_MS = HOUR;
const CWL_ROSTER_MS = 10 * MINUTE;
const ACCOUNT_MS = 2 * HOUR;
// Clan rosters have no hero or troop levels, so everyone is also asked for once a day.
const LEVELS_MS = DAY;
const DISCORD_MEMBERS_MS = 10 * MINUTE;
const FAILED_MS = 10 * MINUTE;
const BATCH = 50;

const familyTags = async () => (await db.select({ tag: clanInfoTable.cocClanTag }).from(clanInfoTable)).map((c) => c.tag);

async function syncClans() {
    const sync = async (tag: string) => {
        const now = new Date();
        try {
            const clan = await cocSync.getClan(tag);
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
    const tags = await familyTags();
    const stale = await due("clan", tags);
    await fetchEach(stale, sync, 2);
    if (stale.length) await report("clans", stale.length);
    return { nextAt: nextDue("clan", tags) };
}

/** Every clan answer is saved on its way in, so asking is enough. */
async function syncCwlClans() {
    const tags = (await db.select({ tag: cwlClanInfoTable.cocClanTag }).from(cwlClanInfoTable)).map((c) => c.tag);
    const stale = await due("cwl-clan", tags);
    await fetchEach(stale, async (tag) => {
        try {
            await cocSync.getClan(tag);
        } catch (error) {
            if (!isFinal(error)) throw error;
        }
        await done("cwl-clan", tag, CWL_CLAN_MS);
    });
    if (stale.length) await report("cwl-clans", stale.length);
    return { nextAt: nextDue("cwl-clan", tags) };
}

async function syncCwlRosters() {
    const season = await resolveSeason();
    if (!season) return;
    const rows = await db
        .selectDistinct({ tag: cwlApplicationTable.assignedTo })
        .from(cwlApplicationTable)
        .where(and(eq(cwlApplicationTable.seasonId, season.id), isNotNull(cwlApplicationTable.assignedTo)));
    const idOf = (tag: string) => `${season.id}:${tag}`;
    const tags = new Map(rows.map(({ tag }) => [idOf(tag!), tag!]));
    const stale = await due("cwl-roster", [...tags.keys()]);
    const found = await fetchEach(
        stale,
        async (id) => {
            const roster = await getCwlRoster(tags.get(id)!, season, cocSync);
            await done("cwl-roster", id, !roster ? HOUR : isFinished(roster) ? DAY : CWL_ROSTER_MS);
            return roster;
        },
        2,
    );
    const saved = found.filter(Boolean).length;
    if (saved) await report("cwl-rosters", saved);
    return { nextAt: nextDue("cwl-roster", [...tags.keys()]) };
}

const failedUntil = new Map<string, number>();

async function syncAccounts() {
    for (let asked = 0; ;) {
        const now = Date.now();
        for (const [tag, until] of failedUntil) if (until <= now) failedUntil.delete(tag);
        const accounts = await db
            .select({ tag: cocAccountTable.cocAccountTag })
            .from(cocAccountTable)
            .where(
                and(
                    or(
                        isNull(cocAccountTable.seenAt),
                        lt(cocAccountTable.seenAt, new Date(now - ACCOUNT_MS)),
                        isNull(cocAccountTable.levelsAt),
                        lt(cocAccountTable.levelsAt, new Date(now - LEVELS_MS)),
                    ),
                    failedUntil.size ? notInArray(cocAccountTable.cocAccountTag, [...failedUntil.keys()]) : undefined,
                ),
            )
            .orderBy(
                sql`${cocAccountTable.seenAt} nulls first`,
                sql`(select max(${cwlApplicationTable.seasonId}) from ${cwlApplicationTable} where ${cwlApplicationTable.cocAccountTag} = ${cocAccountTable.cocAccountTag}) desc nulls last`,
            )
            .limit(BATCH);
        if (!accounts.length) {
            if (asked) await report("accounts", asked);
            const [next] = await db
                .select({
                    at: sql<number>`extract(epoch from min(least(${cocAccountTable.seenAt} + ${ACCOUNT_MS} * interval '1 ms', ${cocAccountTable.levelsAt} + ${LEVELS_MS} * interval '1 ms')))::float8 * 1000`,
                })
                .from(cocAccountTable);
            return { nextAt: next?.at };
        }
        const tags = accounts.map((a) => a.tag);
        for (const tag of tags) failedUntil.set(tag, now + FAILED_MS);
        await refreshPlayers(tags, cocSync);
        asked += tags.length;
    }
}

async function keepBooks() {
    const now = new Date();
    const tags = await familyTags();
    for (const tag of tags) await applyReductions(tag, now).catch((error) => Sentry.captureException(error, { extra: { clanTag: tag } }));
    await forgetOldStats(now);
    await report("strikes", tags.length);
}

async function syncDiscordMembers() {
    const guildId = (await getCachedSettings())?.guildId;
    if (!guildId) return;
    const next = () => ({ nextAt: nextDue("discord-members", [guildId]) });
    if (!(await due("discord-members", [guildId])).length) return next();
    try {
        await report("discord", Object.keys(await refreshGuildMembers()).length);
    } catch (error) {
        if (error instanceof DiscordRateLimitError) return;
        throw error;
    }
    await done("discord-members", guildId, DISCORD_MEMBERS_MS);
    return next();
}

async function syncWeights() {
    if (!(await updateWarWeights())) return { wait: 5 * MINUTE };
}

async function cleanUp() {
    await purgeExpiredData();
    await report("cleanup", 0);
}

let started = false;

export function startSync() {
    if (started) return;
    started = true;
    every("wars", 30 * SECOND, pollWars);
    every("cwl-ping", MINUTE, cwlPingTick);
    every("clans", MINUTE, syncClans);
    every("cwl-clans", MINUTE, syncCwlClans);
    every("cwl-rosters", MINUTE, syncCwlRosters);
    every("accounts", MINUTE, syncAccounts);
    every("discord", MINUTE, syncDiscordMembers);
    every("weights", HOUR, syncWeights);
    every("strikes", 30 * MINUTE, keepBooks);
    every("cleanup", DAY, cleanUp);
}

export async function stopSync() {
    stopTimers();
    await flush();
}
