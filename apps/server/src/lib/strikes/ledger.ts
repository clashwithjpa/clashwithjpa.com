import { db } from "@/lib/db";
import { cocAccountTable, strikeConfigTable, strikeTable } from "@/lib/db/schema";
import { balance, reductionsDue, STARTER_CONFIG, type StrikeConfig } from "@/lib/strikes/rules";
import { savedGameTag } from "@/lib/sync/store";
import { asc, eq, inArray } from "drizzle-orm";

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
export type StrikeRow = typeof strikeTable.$inferSelect;

export async function getConfig(clanTag: string): Promise<StrikeConfig & { saved: boolean }> {
    const [row] = await db.select().from(strikeConfigTable).where(eq(strikeConfigTable.clanTag, clanTag));
    if (!row) return { ...STARTER_CONFIG, saved: false };
    const { kickAt, rules, reduceDays, resetMonths } = row;
    return { kickAt, rules, reduceDays, resetMonths, saved: true };
}

/** Creates the clan's rules if it has none, and holds them so two changes to the same ledger can't overlap. */
export async function lockConfig(tx: Tx, clanTag: string, now: Date) {
    await tx
        .insert(strikeConfigTable)
        .values({ clanTag, ...STARTER_CONFIG, reducedUntil: now })
        .onConflictDoNothing();
    const [row] = await tx.select().from(strikeConfigTable).where(eq(strikeConfigTable.clanTag, clanTag)).for("update");
    return row!;
}

export function byPlayer<T extends { playerTag: string }>(rows: T[]) {
    const players = new Map<string, T[]>();
    for (const row of rows) players.set(row.playerTag, [...(players.get(row.playerTag) ?? []), row]);
    return players;
}

export const readLedger = (tx: Tx | typeof db, clanTag: string) =>
    tx.select().from(strikeTable).where(eq(strikeTable.clanTag, clanTag)).orderBy(asc(strikeTable.createdAt), asc(strikeTable.id));

export async function reduceDue(tx: Tx, clanTag: string, now: Date) {
    const config = await lockConfig(tx, clanTag, now);
    const due = reductionsDue(config, config.reducedUntil, now);
    if (!due.length) return config;

    const players = byPlayer(await readLedger(tx, clanTag));
    const rows: (typeof strikeTable.$inferInsert)[] = [];
    for (const [playerTag, entries] of players) {
        const ledger: { points: number; createdAt: Date }[] = [...entries];
        for (const { at, reset } of due) {
            const { total } = balance(ledger.filter((e) => e.createdAt < at));
            if (!total) continue;
            const row = {
                clanTag,
                playerTag,
                playerName: entries.at(-1)!.playerName,
                points: reset ? -total : -Math.min(1, total),
                reason: reset ? "Strikes reset" : "Scheduled reduction",
                sourceKey: `auto:${at.toISOString().slice(0, 10)}:${playerTag}`,
                createdAt: at,
            };
            rows.push(row);
            ledger.push(row);
            ledger.sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
        }
    }
    if (rows.length) await tx.insert(strikeTable).values(rows).onConflictDoNothing();
    await tx.update(strikeConfigTable).set({ reducedUntil: now }).where(eq(strikeConfigTable.clanTag, clanTag));
    return config;
}

export async function applyReductions(clanTag: string, now: Date) {
    const [config] = await db.select().from(strikeConfigTable).where(eq(strikeConfigTable.clanTag, clanTag));
    if (!config || !reductionsDue(config, config.reducedUntil, now).length) return;
    await db.transaction((tx) => reduceDue(tx, clanTag, now));
}

export async function strikesOf(discordUserIds: string[]) {
    if (!discordUserIds.length) return [];
    const [rows, configs] = await Promise.all([
        db
            // Distinct, or a member with both spellings of a tag linked has every strike twice.
            .selectDistinct({
                id: strikeTable.id,
                discordUserId: cocAccountTable.discordUserId,
                clanTag: strikeTable.clanTag,
                playerTag: strikeTable.playerTag,
                points: strikeTable.points,
                createdAt: strikeTable.createdAt,
            })
            .from(strikeTable)
            .innerJoin(cocAccountTable, eq(savedGameTag(cocAccountTable.cocAccountTag), strikeTable.playerTag))
            .where(inArray(cocAccountTable.discordUserId, discordUserIds))
            .orderBy(asc(strikeTable.createdAt), asc(strikeTable.id)),
        db.select({ clanTag: strikeConfigTable.clanTag, kickAt: strikeConfigTable.kickAt }).from(strikeConfigTable),
    ]);
    const limits = new Map(configs.map((config) => [config.clanTag, config.kickAt]));
    return [...Map.groupBy(rows, (row) => `${row.clanTag} ${row.playerTag}`).values()].flatMap((entries) => {
        const { discordUserId, clanTag, playerTag } = entries[0]!;
        const { total } = balance(entries);
        return total ? [{ discordUserId, clanTag, playerTag, total, atLimit: total >= (limits.get(clanTag) ?? STARTER_CONFIG.kickAt) }] : [];
    });
}

export type StrikeTotal = { total: number; atLimit: boolean };

export function addStrikes(strikes: StrikeTotal[]): StrikeTotal {
    return { total: strikes.reduce((sum, s) => sum + s.total, 0), atLimit: strikes.some((s) => s.atLimit) };
}

export async function strikesByUser(discordUserIds: string[]) {
    const byUser = Map.groupBy(await strikesOf(discordUserIds), (s) => s.discordUserId);
    return new Map([...byUser].map(([id, strikes]) => [id, addStrikes(strikes)]));
}
