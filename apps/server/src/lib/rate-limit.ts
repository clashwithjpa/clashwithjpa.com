import { isIPv6 } from "node:net";
import { config } from "@/lib/config";
import { redis } from "@/lib/redis";
import type { AppEnv } from "@/lib/types";
import type { Context, Env } from "hono";
import { MemoryStore, rateLimiter, type ClientRateLimitInfo, type Store } from "hono-rate-limiter";
import { RedisStore, type RedisReply } from "rate-limit-redis";

export function rateLimitStore<E extends Env = Env>(prefix?: string): Store<E> {
    const shared = new RedisStore({
        prefix,
        sendCommand: (command: string, ...args: string[]) => redis.call(command, ...args) as Promise<RedisReply>,
    }) as unknown as Store<E>;
    const local = new MemoryStore<E>();
    // Without this every request waits for Redis to time out while it's down.
    const offline = () => redis.status !== "ready";
    return {
        init(options) {
            // Retried on first use, so Redis being down at startup must not end in an unhandled rejection.
            void Promise.resolve(shared.init?.(options)).catch(() => {});
            local.init(options);
        },
        get: async (key) => {
            if (offline()) return local.get(key);
            try {
                return await shared.get?.(key);
            } catch {
                return local.get(key);
            }
        },
        increment: async (key) => {
            if (offline()) return local.increment(key);
            try {
                return await shared.increment(key);
            } catch {
                return local.increment(key);
            }
        },
        decrement: (key) => shared.decrement(key),
        resetKey: (key) => shared.resetKey(key),
    };
}

const MINUTE = 60_000;
export const API_KEY_WINDOW_MS = 60 * MINUTE;
export const API_KEY_HOURLY_LIMIT = 600;

/** Requests per minute. One page load can cost 60 reads (one per clan or account), so reads have to survive repeated refreshes. */
export const LIMITS = {
    network: 1200,
    apiKey: 120,
    read: { user: 600, guest: 300 },
    write: { user: 120, guest: 30 },
    costly: { user: 20, guest: 5 },
} as const;

const COSTLY = [
    /^POST \/admin\/coc-accounts\/sync(-war-weights)?$/,
    /^POST \/admin\/cwl-clans\/sync-leagues$/,
    /^POST \/admin\/refresh-discord-usernames$/,
    /^POST \/admin\/settings\/cwl-ping\/(run|test)$/,
    /^POST \/user\/accounts\/(apply|import)$/,
    /^POST \/coc\/player\/[^/]+\/verifytoken$/,
    /^POST \/upload(\/|$)/,
    /^(POST|PUT) \/community\/posts(\/\d+)?$/,
];

// An IPv6 user holds a whole /64 and can switch address at will.
export function networkOf(ip: string): string {
    if (!isIPv6(ip)) return ip;
    const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(ip);
    if (mapped) return mapped[1]!;
    const [head = "", tail] = ip.split("%")[0]!.split("::");
    const left = head ? head.split(":") : [];
    const right = tail ? tail.split(":") : [];
    const groups = tail === undefined ? left : [...left, ...Array<string>(Math.max(0, 8 - left.length - right.length)).fill("0"), ...right];
    return `${groups
        .slice(0, 4)
        .map((group) => parseInt(group, 16).toString(16))
        .join(":")}::/64`;
}

let warned = false;
function clientNetwork(c: Context<AppEnv>): string {
    const ip = c.req.header("cf-connecting-ip") ?? c.req.header("x-forwarded-for")?.split(",")[0]!.trim() ?? c.req.header("x-real-ip");
    if (ip) return networkOf(ip);
    if (!warned && config.NODE_ENV === "production") {
        warned = true;
        console.warn(
            "Rate limits: no client IP header, so every visitor shares one limit. Make the proxy forward cf-connecting-ip or x-forwarded-for.",
        );
    }
    // One shared bucket, so leaving the headers out can't escape the limiter.
    return "unknown";
}

const isAuthPath = (c: Context<AppEnv>) => c.req.path.startsWith("/api/auth/");
const isLocalSite = (c: Context<AppEnv>) => config.NODE_ENV === "development" && c.req.header("origin") === config.JPA_APP_URL;

function tierOf(c: Context<AppEnv>): "read" | "write" | "costly" {
    const { method, path } = c.req;
    if (method === "GET" || method === "HEAD") return "read";
    return COSTLY.some((route) => route.test(`${method} ${path}`)) ? "costly" : "write";
}

function tooMany(c: Context<AppEnv>) {
    const { resetTime } = (c.get as (key: string) => unknown)("rateLimit") as ClientRateLimitInfo;
    const seconds = Math.max(1, Math.ceil(((resetTime?.getTime() ?? Date.now() + MINUTE) - Date.now()) / 1000));
    const wait = seconds < 90 ? `${seconds} second${seconds === 1 ? "" : "s"}` : `${Math.ceil(seconds / 60)} minutes`;
    return c.json({ success: false, error: `Too many requests. Try again in ${wait}.` }, 429);
}

/** Before auth, so made-up sessions and keys are limited too. */
export const networkLimit = rateLimiter<AppEnv>({
    windowMs: MINUTE,
    limit: LIMITS.network,
    skip: isLocalSite,
    keyGenerator: clientNetwork,
    store: rateLimitStore<AppEnv>("rl:network:"),
    handler: tooMany,
});

export const requestLimit = rateLimiter<AppEnv>({
    windowMs: MINUTE,
    limit: (c) => LIMITS[tierOf(c)][c.get("user") ? "user" : "guest"],
    // Better Auth has its own limits, and keys are counted per key below. Costly work counts for everyone.
    skip: (c) => isLocalSite(c) || isAuthPath(c) || (!!c.get("apiKey") && tierOf(c) !== "costly"),
    keyGenerator: (c) => {
        const user = c.get("user");
        return `${tierOf(c)}:${user ? `user:${user.id}` : `ip:${clientNetwork(c)}`}`;
    },
    store: rateLimitStore<AppEnv>("rl:request:"),
    handler: tooMany,
});

export const apiKeyBurstLimit = rateLimiter<AppEnv>({
    windowMs: MINUTE,
    limit: LIMITS.apiKey,
    skip: (c) => !c.get("apiKey"),
    keyGenerator: (c) => c.get("apiKey")!.id,
    store: rateLimitStore<AppEnv>("rl:key-minute:"),
    handler: tooMany,
});

const hourlyStore = rateLimitStore<AppEnv>("rl:key-hour:");

// Better Auth's own key limit restarts its hour on every request, so a key in steady use would never get its quota back.
export const apiKeyHourlyLimit = rateLimiter<AppEnv>({
    windowMs: API_KEY_WINDOW_MS,
    limit: (c) => c.get("apiKey")!.hourlyLimit,
    skip: (c) => !c.get("apiKey"),
    keyGenerator: (c) => c.get("apiKey")!.id,
    store: hourlyStore,
    handler: tooMany,
});

export async function apiKeyHour(keyId: string) {
    const used = await hourlyStore.get?.(keyId);
    if (!used?.totalHits || !used.resetTime || used.resetTime.getTime() <= Date.now()) return { used: 0, resetAt: null };
    return { used: used.totalHits, resetAt: used.resetTime };
}
