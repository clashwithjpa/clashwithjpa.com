import { db } from "@/lib/db";
import { auditLogTable, session, user, verification } from "@/lib/db/schema";
import * as Sentry from "@sentry/node";
import { lt, sql } from "drizzle-orm";

const PURGE_INTERVAL_MS = 24 * 60 * 60 * 1000;
// Stated in the privacy policy, change both together.
const AUDIT_LOG_RETENTION_DAYS = 30;

export async function purgeExpiredData(): Promise<void> {
    await db.delete(auditLogTable).where(lt(auditLogTable.createdAt, sql`now() - make_interval(days => ${AUDIT_LOG_RETENTION_DAYS})`));
    await db.execute(sql`
        with expired as (delete from ${session} where ${lt(session.expiresAt, new Date())} returning user_id, updated_at)
        update ${user} set last_active_at = greatest(last_active_at, latest.updated_at)
        from (select user_id, max(updated_at) as updated_at from expired group by user_id) latest
        where ${user.id} = latest.user_id
    `);
    await db.delete(verification).where(lt(verification.expiresAt, new Date()));
}

export function startRetention(): void {
    const run = () => void purgeExpiredData().catch((error) => Sentry.captureException(error));
    run();
    setInterval(run, PURGE_INTERVAL_MS).unref();
}
