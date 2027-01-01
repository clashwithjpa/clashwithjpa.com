import { randomUUID } from "node:crypto";
import { cocClient } from "@/lib/coc";
import { config } from "@/lib/config";
import { getCwlRoster, hasPassed } from "@/lib/cwl/roster";
import { db } from "@/lib/db";
import { getCwlPingSettings, getPlacedAccounts, getSettings, recordCwlPingRun, resolveSeason, type PlacedAccount } from "@/lib/db/functions";
import { cwlClanInfoTable, cwlSeasonTable } from "@/lib/db/schema";
import { AMBER, buildPost, clean, code, mention, type Message } from "@/lib/discord/post";
import { report } from "@/lib/sync/engine";
import { gameTag } from "@repo/clashofclans-api";
import * as Sentry from "@sentry/node";
import { REST, Routes } from "discord.js";
import { isNotNull, sql } from "drizzle-orm";

type ClanInfo = { tag: string; name: string; badge: string | null; league: string };

export type CwlPingRunSummary = {
    ranAt: Date;
    seasonId: number | null;
    clansChecked: number;
    clansPinged: number;
    usersPinged: number;
    clans: { tag: string; name: string; pending: number }[];
    skippedReason?: string;
};

const POLL_MS = 60_000;

const rest = new REST().setToken(config.JPA_DISCORD_BOT_TOKEN);

async function resolveSeasonId(): Promise<number | null> {
    const settings = await getSettings();
    if (settings?.currentCwlSeasonId != null) return settings.currentCwlSeasonId;

    const latest = await db.select({ id: sql<number | null>`max(${cwlSeasonTable.id})` }).from(cwlSeasonTable);
    return latest[0]?.id ?? null;
}

// Discord allows 25 characters.
export const newNonce = () => randomUUID().slice(0, 18);

export const openClanButton = (clanTag: string) => ({
    label: "Open clan in game",
    emoji: "🎮",
    url: `https://link.clashofclans.com/en?action=OpenClanProfile&tag=${encodeURIComponent(gameTag(clanTag))}`,
});

export function reminderMessages({ clan, missing, joined }: { clan: ClanInfo; missing: PlacedAccount[]; joined: PlacedAccount[] }): Message[] {
    const people = Map.groupBy(missing, (player) => player.owner.discordId);
    return buildPost({
        nonce: newNonce(),
        color: AMBER,
        badge: clan.badge,
        title: `⚔️ Join for CWL · ${clean(clan.name)}`,
        intro: [`${clean(clan.league)} · **${joined.length}** / ${joined.length + missing.length} joined`],
        blocks: [
            {
                head: `### ⏳ Still to join · ${missing.length}`,
                lines: [...people].map(([discordId, accounts]) => ({
                    discordId,
                    text: `> ${mention(
                        accounts.map((player) => player.name),
                        discordId,
                    )}`,
                })),
            },
        ],
        extra: joined.length ? { label: `Already in · ${joined.length}`, text: joined.map((player) => code(player.name)).join(", ") } : null,
        footer: "Join with the account shown next to your name. Can't make it? Tell your leaders early.",
        button: openClanButton(clan.tag),
    });
}

async function send(channelId: string, body: Message) {
    await rest.post(Routes.channelMessages(channelId), { body });
}

async function sendReminder(channelId: string, reminder: Parameters<typeof reminderMessages>[0]): Promise<boolean> {
    try {
        for (const message of reminderMessages(reminder)) await send(channelId, message);
        return true;
    } catch (error) {
        Sentry.captureException(error, { extra: { clanTag: reminder.clan.tag } });
        return false;
    }
}

export async function sendTestPing(channelId: string): Promise<void> {
    const [clan] = await db
        .select({ badge: cwlClanInfoTable.cocClanBadge })
        .from(cwlClanInfoTable)
        .where(isNotNull(cwlClanInfoTable.cocClanBadge))
        .limit(1);
    const [message] = buildPost({
        nonce: newNonce(),
        color: AMBER,
        badge: clan?.badge ?? null,
        title: "✅ CWL reminder test",
        intro: ["The bot can post here. Nobody was pinged."],
        blocks: [{ head: "### ⏳ Still to join · 1", lines: [{ discordId: null, text: `> ${mention(["Example player"], null)}` }] }],
        extra: { label: "Already in · 1", text: code("Another player") },
        footer: "Real reminders look like this and ping the people who still have to join.",
    });
    await send(channelId, message!);
}

let running = false;

export async function runCwlPingCheck(): Promise<CwlPingRunSummary> {
    if (running) return { ...emptyRun(), skippedReason: "Another run is still going" };
    running = true;
    try {
        return await checkAndPing();
    } finally {
        running = false;
    }
}

const emptyRun = (): CwlPingRunSummary => ({
    ranAt: new Date(),
    seasonId: null,
    clansChecked: 0,
    clansPinged: 0,
    usersPinged: 0,
    clans: [],
});

const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

async function checkAndPing(): Promise<CwlPingRunSummary> {
    const base = emptyRun();
    const { ranAt } = base;
    const record = (summary: string) => recordCwlPingRun({ ranAt, summary });
    const skip = async (skippedReason: string, seasonId: number | null = null) => {
        await record(skippedReason);
        return { ...base, seasonId, skippedReason };
    };

    try {
        const pingSettings = await getCwlPingSettings();
        const channelId = pingSettings?.channelId;
        if (!channelId) return await skip("No channel selected");

        const seasonId = await resolveSeasonId();
        const season = seasonId == null ? null : await resolveSeason(seasonId);
        if (!season) return await skip("No CWL season is configured");
        if (await hasPassed(season)) return await skip(`${season.name} is already over`, seasonId);

        const assigned = await getPlacedAccounts(season.id);
        if (assigned.length === 0) return await skip("No assigned CWL applications this season", seasonId);

        const byClan = new Map<string, { info: ClanInfo; applicants: PlacedAccount[] }>();
        for (const { clan, account } of assigned) {
            const tag = gameTag(clan.tag);
            if (!byClan.has(tag)) byClan.set(tag, { info: { ...clan, tag }, applicants: [] });
            byClan.get(tag)!.applicants.push(account);
        }

        let started = 0;
        let clansPinged = 0;
        let failed = 0;
        const pingedUserIds = new Set<string>();
        const clans: CwlPingRunSummary["clans"] = [];

        for (const [clanTag, { info, applicants }] of byClan) {
            try {
                // The roster is fixed at sign-up, so joining later doesn't help.
                if (await getCwlRoster(clanTag, season)) {
                    started++;
                    continue;
                }
                const clan = await cocClient.getClan(clanTag);
                const memberTags = new Set(clan.memberList.map((m) => gameTag(m.tag)));

                const { joined = [], missing = [] } = Object.groupBy(applicants, ({ tag }) => (memberTags.has(tag) ? "joined" : "missing"));
                if (!missing.length) continue;
                const pendingUserIds = [...new Set(missing.map((applicant) => applicant.owner.discordId))];
                clans.push({ tag: clanTag, name: info.name, pending: pendingUserIds.length });

                const ok = await sendReminder(channelId, { clan: { ...info, badge: clan.badgeUrls?.medium ?? info.badge }, missing, joined });
                if (ok) {
                    clansPinged++;
                    for (const id of pendingUserIds) pingedUserIds.add(id);
                } else failed++;
            } catch (error) {
                failed++;
                Sentry.captureException(error, { extra: { clanTag } });
            }
        }

        const usersPinged = pingedUserIds.size;
        const clansChecked = byClan.size - started;
        const outcome =
            usersPinged > 0
                ? `Pinged ${count(usersPinged, "person", "people")} across ${count(clansPinged, "clan")}`
                : failed
                  ? "Nobody was pinged"
                  : clansChecked
                    ? `Everyone has joined, checked ${count(clansChecked, "clan")}`
                    : "CWL has started in every clan, so there is nobody to remind";
        await report("cwl-ping", usersPinged);
        await record(failed ? `${outcome}, ${count(failed, "clan")} failed` : outcome);
        return { ranAt, seasonId, clansChecked, clansPinged, usersPinged, clans };
    } catch (error) {
        Sentry.captureException(error);
        await record("Run failed, see server logs").catch(() => {});
        return { ...base, skippedReason: "Run failed, see server logs" };
    }
}

export const nextPingAt = (settings: Awaited<ReturnType<typeof getCwlPingSettings>>) =>
    settings?.enabled ? new Date(Math.max(Date.now(), (settings.lastRunAt?.getTime() ?? 0) + Math.max(1, settings.intervalMinutes) * 60_000)) : null;

let lastTry = 0;

export async function cwlPingTick() {
    const settings = await getCwlPingSettings();
    if (!settings?.enabled) return { wait: POLL_MS };
    const now = Date.now();
    // Stops redeploys and crash loops from pinging everyone again. `lastTry` covers a run that couldn't be saved.
    const last = Math.max(...[lastTry, settings.lastRunAt?.getTime() ?? 0].filter((at) => at <= now));
    const left = last + Math.max(1, settings.intervalMinutes) * 60_000 - now;
    if (left > 0) return { wait: Math.min(POLL_MS, left) };
    lastTry = now;
    await runCwlPingCheck();
    return { wait: POLL_MS };
}
