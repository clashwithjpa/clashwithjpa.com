import { db } from "@/lib/db";
import { auditLogTable, session, verification } from "@/lib/db/schema";
import * as Sentry from "@sentry/node";
import { and, isNotNull, lt, or, sql } from "drizzle-orm";

const PURGE_INTERVAL_MS = 24 * 60 * 60 * 1000;
// Stated in the privacy policy, change both together.
const AUDIT_LOG_RETENTION_DAYS = 30;

export async function purgeExpiredData(): Promise<void> {
    await db.delete(auditLogTable).where(lt(auditLogTable.createdAt, sql`now() - make_interval(days => ${AUDIT_LOG_RETENTION_DAYS})`));
    // Keep each user's newest session, "last active" is read from it.
    const expired = lt(session.expiresAt, new Date());
    await db
        .delete(session)
        .where(
            and(
                expired,
                sql`exists (select 1 from ${session} newer where newer.user_id = ${session.userId} and newer.updated_at > ${session.updatedAt})`,
            ),
        );
    await db
        .update(session)
        // Without updatedAt, `$onUpdate` would mark the user as active now.
        .set({ ipAddress: null, userAgent: null, location: null, updatedAt: sql`${session.updatedAt}` })
        .where(and(expired, or(isNotNull(session.ipAddress), isNotNull(session.userAgent), isNotNull(session.location))));
    await db.delete(verification).where(lt(verification.expiresAt, new Date()));
}

export function startRetention(): void {
    const run = () => void purgeExpiredData().catch((error) => Sentry.captureException(error));
    run();
    setInterval(run, PURGE_INTERVAL_MS).unref();
}
