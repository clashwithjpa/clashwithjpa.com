import { cocClient } from "@/lib/coc";
import { config } from "@/lib/config";
import { db } from "@/lib/db";
import { strikeConfigTable, strikePostTable, strikeSkipTable, strikeTable } from "@/lib/db/schema";
import { ownersOf, readSeason, STUCK_MS, type StrikeClan } from "@/lib/strikes/board";
import { byPlayer, readLedger, reduceDue } from "@/lib/strikes/ledger";
import { noticeMessages, strikesMessages } from "@/lib/strikes/message";
import { balance, type StrikeConfig, type StrikeNoticeItem } from "@/lib/strikes/rules";
import * as Sentry from "@sentry/node";
import { DiscordAPIError, REST, Routes } from "discord.js";
import { and, asc, eq, inArray, lt, or } from "drizzle-orm";

const rest = new REST({ timeout: 10_000, retries: 1 }).setToken(config.JPA_DISCORD_BOT_TOKEN);

export type NewStrike = { key?: string; playerTag: string; playerName: string; points: number; reason: string; context?: string | null };
export type DiscordOutcome = { state: "off" | "sent" | "failed"; error: string | null };

export class NothingToPostError extends Error {}

async function claim(clanTag: string, postId: number) {
    const stuck = new Date(Date.now() - STUCK_MS);
    const [post] = await db
        .update(strikePostTable)
        .set({ discordState: "sending", discordError: null })
        .where(
            and(
                eq(strikePostTable.id, postId),
                eq(strikePostTable.clanTag, clanTag),
                or(
                    inArray(strikePostTable.discordState, ["off", "failed"]),
                    and(eq(strikePostTable.discordState, "sending"), lt(strikePostTable.createdAt, stuck)),
                ),
            ),
        )
        .returning();
    return post ?? null;
}

function reasonOf(error: unknown): string {
    if (error instanceof DiscordAPIError) {
        if (error.code === 10003) return "The strike log channel was deleted";
        if (error.code === 50001 || error.code === 50013) return "The bot isn't allowed to post in that channel";
    } else return "Discord isn't answering";
    return "Discord refused the message";
}

export async function sendPost(clan: StrikeClan, postId: number): Promise<DiscordOutcome | null> {
    const channelId = clan.discordStrikeChannelId;
    if (!channelId) return { state: "off", error: null };
    const post = await claim(clan.cocClanTag, postId);
    if (!post) return null;

    let outcome: DiscordOutcome = { state: "sent", error: null };
    try {
        const { cocClanTag: clanTag } = clan;
        const [ledger, [saved], profile] = await Promise.all([
            readLedger(db, clanTag),
            db.select({ kickAt: strikeConfigTable.kickAt }).from(strikeConfigTable).where(eq(strikeConfigTable.clanTag, clanTag)),
            cocClient.getClan(clanTag).catch(() => null),
        ]);
        const strikes = ledger.filter((row) => row.postId === postId);
        const owners = await ownersOf([...strikes.map((s) => s.playerTag), ...(post.items ?? []).map((i) => i.playerTag)]);
        const base = {
            id: post.id,
            clanTag,
            clanName: clan.cocClanName ?? clan.cocClanCode,
            badge: profile?.badgeUrls?.medium ?? null,
            note: post.note,
            owners,
        };
        const players = byPlayer(ledger);
        const messages =
            post.kind === "notice"
                ? noticeMessages({ ...base, items: post.items ?? [], endsAt: post.endsAt! })
                : strikesMessages({
                      ...base,
                      kickAt: saved?.kickAt ?? 0,
                      players: [...byPlayer(strikes)].map(([playerTag, added]) => {
                          const { total, active } = balance(players.get(playerTag) ?? []);
                          const earlier = active.filter((row) => row.postId !== postId).toReversed();
                          return { playerTag, playerName: added.at(-1)!.playerName, total, added, earlier };
                      }),
                  });
        for (const body of messages) await rest.post(Routes.channelMessages(channelId), { body });
    } catch (error) {
        Sentry.captureException(error, { extra: { postId } });
        outcome = { state: "failed", error: reasonOf(error) };
    }
    await db.update(strikePostTable).set({ discordState: outcome.state, discordError: outcome.error }).where(eq(strikePostTable.id, postId));
    return outcome;
}

export async function postStrikes(clan: StrikeClan, input: { entries: NewStrike[]; note: string | null; userId: string }, now = new Date()) {
    const { cocClanTag: clanTag } = clan;
    return db.transaction(async (tx) => {
        await reduceDue(tx, clanTag, now);
        const before = byPlayer(await readLedger(tx, clanTag));
        const [post] = await tx
            .insert(strikePostTable)
            .values({ clanTag, kind: "strikes", note: input.note, createdBy: input.userId, createdAt: now })
            .returning();
        const added = await tx
            .insert(strikeTable)
            .values(
                input.entries.map(({ key, playerTag, playerName, points, reason, context }) => ({
                    clanTag,
                    playerTag,
                    playerName,
                    points,
                    reason,
                    context: context || null,
                    sourceKey: key ?? null,
                    postId: post!.id,
                    createdAt: now,
                })),
            )
            .onConflictDoNothing()
            .returning();
        if (!added.length) throw new NothingToPostError();
        const after = byPlayer(await readLedger(tx, clanTag));
        const players = [...byPlayer(added)].map(([tag, rows]) => ({
            tag,
            name: rows[0]!.playerName,
            before: balance(before.get(tag) ?? []).total,
            after: balance(after.get(tag) ?? []).total,
        }));
        return { postId: post!.id, added: added.length, players };
    });
}

export async function postNotice(
    clan: StrikeClan,
    input: { playerTags: string[]; half: boolean; note: string | null; userId: string },
    now = new Date(),
) {
    const season = await readSeason(clan.cocClanTag, now);
    const wanted = new Set(input.playerTags);
    const need = (full: number) => (input.half ? Math.ceil(full / 2) : full);
    const donations = need(clan.donationsRequirement);
    const attacks = need(clan.attacksRequirement);
    const items = season.members
        .filter((m) => wanted.has(m.tag))
        .flatMap((m): StrikeNoticeItem[] => {
            const player = { playerTag: m.tag, playerName: m.name };
            return [
                ...(m.donations < donations ? [{ ...player, kind: "donations" as const, value: m.donations, target: donations }] : []),
                ...(m.attacks !== null && m.attacks < attacks ? [{ ...player, kind: "attacks" as const, value: m.attacks, target: attacks }] : []),
            ];
        });
    if (!items.length) throw new NothingToPostError();
    const [post] = await db
        .insert(strikePostTable)
        .values({ clanTag: clan.cocClanTag, kind: "notice", note: input.note, items, endsAt: season.endsAt, createdBy: input.userId, createdAt: now })
        .returning();
    return { postId: post!.id, players: [...new Map(items.map((i) => [i.playerTag, i.playerName]))].map(([tag, name]) => ({ tag, name })) };
}

export async function skipSuggestions(clanTag: string, keys: string[], skip: boolean) {
    if (skip) {
        await db
            .insert(strikeSkipTable)
            .values(keys.map((sourceKey) => ({ clanTag, sourceKey })))
            .onConflictDoNothing();
    } else await db.delete(strikeSkipTable).where(and(eq(strikeSkipTable.clanTag, clanTag), inArray(strikeSkipTable.sourceKey, keys)));
}

/** Adds an entry that cancels out each total. Deleting the strikes instead would get them all suggested again. */
export async function clearStrikes(clanTag: string, now = new Date()) {
    return db.transaction(async (tx) => {
        await reduceDue(tx, clanTag, now);
        const rows = [...byPlayer(await readLedger(tx, clanTag))].flatMap(([playerTag, entries]) => {
            const { total } = balance(entries);
            return total
                ? [{ clanTag, playerTag, playerName: entries.at(-1)!.playerName, points: -total, reason: "Strikes cleared", createdAt: now }]
                : [];
        });
        if (rows.length) await tx.insert(strikeTable).values(rows);
        return rows.length;
    });
}

export async function removeStrike(clanTag: string, id: number) {
    return db.transaction(async (tx) => {
        const [row] = await tx
            .delete(strikeTable)
            .where(and(eq(strikeTable.id, id), eq(strikeTable.clanTag, clanTag)))
            .returning();
        if (!row) return null;
        // Keeps a strike somebody took back from being suggested again.
        if (row.sourceKey) await tx.insert(strikeSkipTable).values({ clanTag, sourceKey: row.sourceKey }).onConflictDoNothing();
        const entries = await tx
            .select()
            .from(strikeTable)
            .where(and(eq(strikeTable.clanTag, clanTag), eq(strikeTable.playerTag, row.playerTag)))
            .orderBy(asc(strikeTable.createdAt), asc(strikeTable.id));
        return { row, total: balance(entries).total };
    });
}

export async function saveConfig(clanTags: string[], next: StrikeConfig, now = new Date()) {
    await db.transaction(async (tx) => {
        // Always in the same order, or two saves at once could each wait for a clan the other holds.
        for (const clanTag of clanTags.toSorted()) await reduceDue(tx, clanTag, now);
        // From now on, or days added today would also count for the past.
        await tx
            .update(strikeConfigTable)
            .set({ ...next, updatedAt: now, reducedUntil: now })
            .where(inArray(strikeConfigTable.clanTag, clanTags));
    });
}
