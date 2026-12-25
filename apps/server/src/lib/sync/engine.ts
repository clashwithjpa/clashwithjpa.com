import { reportCocError } from "@/lib/coc";
import { redis } from "@/lib/redis";
import * as Sentry from "@sentry/node";

const MAX_RETRY_MS = 15 * 60_000;

const timers = new Map<string, ReturnType<typeof setTimeout>>();
let stopped = false;

export function every(name: string, everyMs: number, run: () => Promise<number | void>) {
    let failures = 0;
    const tick = async () => {
        let delay = everyMs;
        try {
            delay = (await run()) ?? everyMs;
            failures = 0;
        } catch (error) {
            Sentry.withScope((scope) => {
                scope.setTag("sync", name);
                reportCocError(error);
            });
            delay = Math.min(MAX_RETRY_MS, 60_000 * 2 ** failures++);
        }
        if (!stopped)
            timers.set(
                name,
                setTimeout(() => void tick(), delay),
            );
    };
    void tick();
}

export function stopTimers() {
    stopped = true;
    for (const timer of timers.values()) clearTimeout(timer);
}

const doneUntil = new Map<string, number>();
const keyOf = (kind: string, id: string) => `sync:${kind}:${id}`;

export async function due(kind: string, ids: string[]) {
    const now = Date.now();
    const left = ids.filter((id) => (doneUntil.get(keyOf(kind, id)) ?? 0) <= now);
    if (!left.length) return left;
    const saved = await redis.mget(left.map((id) => keyOf(kind, id))).catch(() => []);
    return left.filter((_, i) => Number(saved[i] ?? 0) <= now);
}

export async function done(kind: string, id: string, forMs: number) {
    const until = Date.now() + forMs;
    doneUntil.set(keyOf(kind, id), until);
    await redis.set(keyOf(kind, id), until, "PX", forMs).catch(() => {});
}
