import { setTimeout as sleep } from "node:timers/promises";
import { cocClient } from "@/lib/coc";
import { config } from "@/lib/config";
import { newNonce, openClanButton } from "@/lib/cwl/ping";
import { getCwlRoster, hasPassed } from "@/lib/cwl/roster";
import { getPlacedAccounts, resolveSeason, type PlacedAccount } from "@/lib/db/functions";
import { AMBER, buildPost, clean, code } from "@/lib/discord/post";
import { redis } from "@/lib/redis";
import { gameTag } from "@repo/clashofclans-api";
import * as Sentry from "@sentry/node";
import { DiscordAPIError, RateLimitError, REST, Routes, type APIDMChannel } from "discord.js";

export const DM_STATUSES = ["sent", "recent", "closed", "failed", "later"] as const;
export type DmResult = { discordId: string; name: string; status: (typeof DM_STATUSES)[number]; dmAt: string | null };

// Discord can block a bot that opens many DMs at once.
const GAP_MS = 1000;
const REMEMBER_S = 6 * 3600;
const RESEND_GAP_S = 60;
const OPENING_TOO_FAST = 40003;
const CANT_DM = new Set([50007, 50278]);

// A long rate limit stops the batch instead of keeping the request open.
const rest = new REST({ timeout: 10_000, retries: 1, rejectOnRateLimit: ({ retryAfter }) => retryAfter > 5000 }).setToken(
    config.JPA_DISCORD_BOT_TOKEN,
);

const sentKey = (clanTag: string, discordId: string) => `cwl-dm:${gameTag(clanTag)}:${discordId}`;

export async function lastDms(people: { clanTag: string; discordId: string }[]): Promise<(string | null)[]> {
    if (!people.length) return [];
    return redis.mget(people.map((p) => sentKey(p.clanTag, p.discordId))).catch(() => people.map(() => null));
}

let nextSlot = 0;
function slot() {
    const now = Date.now();
    const at = Math.max(now, nextSlot);
    nextSlot = at + GAP_MS;
    return sleep(at - now);
}

export function dmMessage(clan: { tag: string; name: string; badge: string | null; league: string }, accounts: PlacedAccount[]) {
    return buildPost({
        nonce: newNonce(),
        color: AMBER,
        badge: clan.badge,
        title: "⚔️ You still have to join for CWL",
        intro: [`**${clean(clan.name)}** · ${clean(clan.league)}`],
        blocks: [
            {
                head: `### Join with ${accounts.length === 1 ? "this account" : "these accounts"}`,
                lines: accounts.map((account) => ({ discordId: null, text: `> ${code(account.name)} · TH${account.townHall}` })),
            },
        ],
        footer: "Your leaders sent you this. Already joined? Ignore it. Can't make it? Tell them early.",
        button: openClanButton(clan.tag),
    });
}

async function sendDm(discordId: string, messages: ReturnType<typeof dmMessage>) {
    const channel = (await rest.post(Routes.userChannels(), { body: { recipient_id: discordId } })) as APIDMChannel;
    for (const body of messages) await rest.post(Routes.channelMessages(channel.id), { body });
}

/** DMs everyone missing when `accountTags` is left out. Null when this CWL is already over. */
export async function dmMissing(clanTag: string, accountTags?: string[], again = false): Promise<DmResult[] | null> {
    const season = await resolveSeason();
    if (season && (await hasPassed(season))) return null;
    // The roster is fixed at sign-up, so joining later doesn't help.
    if (!season || (await getCwlRoster(clanTag, season))) return [];
    const [placed, live] = await Promise.all([getPlacedAccounts(season.id), cocClient.getClan(clanTag)]);
    const members = new Set(live.memberList.map((m) => gameTag(m.tag)));
    const rows = placed.filter((row) => gameTag(row.clan.tag) === gameTag(clanTag) && !members.has(row.account.tag));
    const wanted = accountTags && new Set(accountTags.map(gameTag));

    const results: DmResult[] = [];
    let stop = false;
    for (const [discordId, theirs] of Map.groupBy(rows, (row) => row.account.owner.discordId)) {
        if (wanted && !theirs.some((row) => wanted.has(row.account.tag))) continue;
        const { clan, account } = theirs[0]!;
        const done = (status: DmResult["status"], dmAt: string | null = null) => results.push({ discordId, name: account.owner.name, status, dmAt });
        if (stop) {
            done("later");
            continue;
        }

        // Claimed before sending, so two people clicking at once can't DM someone twice.
        const key = sentKey(clanTag, discordId);
        const now = new Date().toISOString();
        const resend = again && (await redis.get(key));
        const claimed = resend ? await redis.set(`${key}:again`, now, "EX", RESEND_GAP_S, "NX") : await redis.set(key, now, "EX", REMEMBER_S, "NX");
        if (!claimed) {
            done("recent", await redis.get(key));
            continue;
        }
        try {
            await slot();
            await sendDm(
                discordId,
                dmMessage(
                    { ...clan, badge: live.badgeUrls?.medium ?? clan.badge },
                    theirs.map((row) => row.account),
                ),
            );
            if (resend) await redis.set(key, now, "EX", REMEMBER_S).catch(() => {});
            done("sent", now);
        } catch (error) {
            await redis.del(resend ? `${key}:again` : key).catch(() => {});
            if (error instanceof DiscordAPIError && CANT_DM.has(Number(error.code))) {
                done("closed", resend || null);
                continue;
            }
            stop = true;
            if (error instanceof RateLimitError || (error instanceof DiscordAPIError && error.code === OPENING_TOO_FAST))
                done("later", resend || null);
            else {
                Sentry.captureException(error, { extra: { clanTag } });
                done("failed", resend || null);
            }
        }
    }
    return results;
}
