import { reportCocError } from "@/lib/coc";
import { redis } from "@/lib/redis";
import * as Sentry from "@sentry/node";

const MAX_RETRY_MS = 15 * 60_000;
const REPORTS_KEY = "sync-reports";

type Job = { timer?: ReturnType<typeof setTimeout>; running: boolean; failed: boolean; nextAt: number };
type Next = { wait?: number; nextAt?: number };

const jobs = new Map<string, Job>();
let stopped = false;

/** `nextAt` is only for show, when a job checks more often than it has something to do. */
export function every(name: string, everyMs: number, run: () => Promise<Next | void>) {
    const job: Job = { running: false, failed: false, nextAt: Date.now() };
    jobs.set(name, job);
    let failures = 0;
    const tick = async () => {
        let next: Next = {};
        job.running = true;
        try {
            next = (await run()) ?? {};
            failures = 0;
        } catch (error) {
            Sentry.withScope((scope) => {
                scope.setTag("sync", name);
                reportCocError(error);
            });
            next = { wait: Math.min(MAX_RETRY_MS, 60_000 * 2 ** failures++) };
        }
        const wait = next.wait ?? everyMs;
        job.running = false;
        job.failed = failures > 0;
        job.nextAt = Math.max(Date.now() + wait, next.nextAt ?? 0);
        if (!stopped) job.timer = setTimeout(() => void tick(), wait);
    };
    void tick();
}

export function stopTimers() {
    stopped = true;
    for (const { timer } of jobs.values()) clearTimeout(timer);
}

type Report = { at: number; count: number };
const reports = new Map<string, Report>();

export async function report(name: string, count: number) {
    const entry = { at: Date.now(), count };
    reports.set(name, entry);
    await redis.hset(REPORTS_KEY, name, JSON.stringify(entry)).catch(() => {});
}

export async function jobStates() {
    const saved = await redis.hgetall(REPORTS_KEY).catch((): Record<string, string> => ({}));
    return [...jobs].map(([name, { running, failed, nextAt }]) => {
        const last = reports.get(name) ?? (saved[name] ? (JSON.parse(saved[name]) as Report) : null);
        return { name, running, failed, nextAt: new Date(nextAt), lastAt: last && new Date(last.at), count: last?.count ?? null };
    });
}

const doneUntil = new Map<string, number>();
const keyOf = (kind: string, id: string) => `sync:${kind}:${id}`;

export async function due(kind: string, ids: string[]) {
    const now = Date.now();
    const left = ids.filter((id) => (doneUntil.get(keyOf(kind, id)) ?? 0) <= now);
    if (!left.length) return left;
    const saved = await redis.mget(left.map((id) => keyOf(kind, id))).catch(() => []);
    return left.filter((id, i) => {
        const until = Number(saved[i] ?? 0);
        if (until > now) doneUntil.set(keyOf(kind, id), until);
        return until <= now;
    });
}

export async function done(kind: string, id: string, forMs: number) {
    const until = Date.now() + forMs;
    doneUntil.set(keyOf(kind, id), until);
    await redis.set(keyOf(kind, id), until, "PX", forMs).catch(() => {});
}

export const nextDue = (kind: string, ids: string[]) => (ids.length ? Math.min(...ids.map((id) => doneUntil.get(keyOf(kind, id)) ?? 0)) : undefined);
