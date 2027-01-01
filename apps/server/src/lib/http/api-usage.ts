import { db } from "@/lib/db";
import { apikey, apiKeyUsageTable } from "@/lib/db/schema";
import type { AppEnv } from "@/lib/types";
import * as Sentry from "@sentry/node";
import { eq, lt, sql } from "drizzle-orm";
import { createMiddleware } from "hono/factory";
import { routePath } from "hono/route";

type UsageRow = typeof apiKeyUsageTable.$inferInsert;

const FLUSH_INTERVAL_MS = 5_000;
const FLUSH_MAX_ROWS = 200;
const PRUNE_INTERVAL_MS = 60 * 60 * 1000;
const RETENTION_DAYS = 30;
const BUFFER_CAP = 5_000;

let buffer: UsageRow[] = [];
let flushing = false;

const column = (col: { name: string }) => sql.raw(`"${col.name}"`);

/** `WHERE EXISTS` skips revoked keys, since one foreign key failure would abort the whole batch. Arrays need `sql.param`, or drizzle expands them. */
export async function flushApiUsage(): Promise<void> {
    if (flushing || buffer.length === 0) return;
    flushing = true;
    const rows = buffer;
    buffer = [];
    const cols = apiKeyUsageTable;
    try {
        await db.execute(sql`
            INSERT INTO ${cols} (${column(cols.keyId)}, ${column(cols.userId)}, ${column(cols.method)}, ${column(cols.path)}, ${column(cols.status)}, ${column(cols.durationMs)})
            SELECT v.* FROM unnest(
                ${sql.param(rows.map((r) => r.keyId))}::text[],
                ${sql.param(rows.map((r) => r.userId ?? null))}::text[],
                ${sql.param(rows.map((r) => r.method))}::text[],
                ${sql.param(rows.map((r) => r.path))}::text[],
                ${sql.param(rows.map((r) => r.status))}::int[],
                ${sql.param(rows.map((r) => r.durationMs))}::int[]
            ) AS v(key_id, user_id, method, path, status, duration_ms)
            WHERE EXISTS (SELECT 1 FROM ${apikey} WHERE ${apikey.id} = v.key_id)
        `);
        const totals = new Map<string, number>();
        for (const { keyId } of rows) totals.set(keyId, (totals.get(keyId) ?? 0) + 1);
        for (const [keyId, n] of totals) {
            await db
                .update(apikey)
                .set({ requestCount: sql`coalesce(${apikey.requestCount}, 0) + ${n}` })
                .where(eq(apikey.id, keyId));
        }
    } catch (err) {
        Sentry.captureException(err, { tags: { api_usage_rows: String(rows.length) } });
    } finally {
        flushing = false;
    }
}

async function prune(): Promise<void> {
    try {
        await db.delete(apiKeyUsageTable).where(lt(apiKeyUsageTable.createdAt, sql`now() - INTERVAL '${sql.raw(String(RETENTION_DAYS))} days'`));
    } catch (err) {
        Sentry.captureException(err);
    }
}

const flushTimer = setInterval(() => void flushApiUsage(), FLUSH_INTERVAL_MS);
const pruneTimer = setInterval(() => void prune(), PRUNE_INTERVAL_MS);
flushTimer.unref?.();
pruneTimer.unref?.();

export function recordApiUsage(row: UsageRow): void {
    if (buffer.length >= BUFFER_CAP) buffer.shift();
    buffer.push(row);
    if (buffer.length >= FLUSH_MAX_ROWS) void flushApiUsage();
}

export const apiUsageMiddleware = createMiddleware<AppEnv>(async (c, next) => {
    if (!c.req.header("x-api-key")) {
        await next();
        return;
    }

    const startedAt = performance.now();
    await next();

    const apiKey = c.get("apiKey");
    if (!apiKey) return;

    recordApiUsage({
        keyId: apiKey.id,
        userId: apiKey.userId,
        method: c.req.method,
        // The route pattern, not the resolved URL, or one endpoint would fan out into thousands of rows.
        path: routePath(c),
        status: c.res.status,
        durationMs: Math.round(performance.now() - startedAt),
    });
});
