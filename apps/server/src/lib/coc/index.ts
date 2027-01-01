import { config } from "@/lib/config";
import { redis } from "@/lib/redis";
import { keepClan, keepPlayer } from "@/lib/sync/store";
import type { AppEnv } from "@/lib/types";
import { ROLE_LEVELS, roleLevel } from "@repo/auth-shared";
import { ClashAPIError, ClashOfClansAPI, type Lane } from "@repo/clashofclans-api";
import * as Sentry from "@sentry/node";
import { tryGetContext } from "hono/context-storage";

/** Staff at a page go first, then everyone else at a page. API keys come after live wars, so a busy script can't slow the site. */
function requestLane(): Lane {
    const c = tryGetContext<AppEnv>();
    if (!c) return "live";
    if (c.get("apiKey")) return "api";
    return roleLevel(c.get("user")?.role) >= ROLE_LEVELS.reviewer ? "staff" : "member";
}

export const cocClient = new ClashOfClansAPI({
    baseUrl: config.PUBLIC_COC_API_BASE_URI,
    apiToken: config.JPA_COC_API_TOKEN,
    redis,
    rateLimit: { perSecond: 30, syncPerSecond: 10 },
    lane: requestLane,
    onPlayer: keepPlayer,
    onClan: keepClan,
});

export const cocSync = cocClient.at("sync");

// A refused token is our problem, so it counts as the game being unavailable.
const statusOf = (error: unknown) => (error instanceof ClashAPIError ? (error.tokenRefused ? 401 : error.status) : null);

export const isFinal = (error: unknown) => [400, 403, 404].includes(statusOf(error) ?? 0);

export function reportCocError(error: unknown) {
    // 503 is the game's own maintenance.
    if (![403, 404, 503].includes(statusOf(error) ?? 0)) Sentry.captureException(error);
}

export function cocErrorStatus(error: unknown) {
    const status = statusOf(error);
    if (status === 401) return 503;
    return status === 403 || status === 404 || status === 503 ? status : 500;
}
