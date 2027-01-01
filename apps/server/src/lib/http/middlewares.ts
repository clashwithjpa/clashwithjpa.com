import { isAuthenticated, type AuthCheckFn } from "@/lib/auth/functions";
import { getApiKeyOwner } from "@/lib/db/functions";
import { isApiKeyAllowedPath } from "@/lib/http/api-access";
import { API_KEY_HOURLY_LIMIT } from "@/lib/http/rate-limit";
import type { AppEnv } from "@/lib/types";
import { auth } from "@lib/auth";
import { maxPermLevel, permLevel } from "@repo/auth-shared";
import { createMiddleware } from "hono/factory";

// The key is valid but out of budget, so consumers should back off instead of rotating credentials.
const QUOTA_ERROR_CODES = new Set(["RATE_LIMIT_EXCEEDED", "USAGE_EXCEEDED"]);

// `session` stays null: a key is never a session.
const resolveApiKey = createMiddleware<AppEnv>(async (c, next) => {
    const rawKey = c.req.header("x-api-key")!;

    if (!isApiKeyAllowedPath(c.req.path)) {
        return c.json({ success: false, error: "This endpoint is not available to API keys" }, 403);
    }

    // Also counts the request against the key's limits, so it must run exactly once per request.
    const result = await auth.api.verifyApiKey({ body: { key: rawKey } });
    if (!result.valid || !result.key) {
        const quotaExhausted = !!result.error && QUOTA_ERROR_CODES.has(result.error.code);
        return c.json({ success: false, error: result.error?.message ?? "Invalid API key" }, quotaExhausted ? 429 : 401);
    }

    const owner = await getApiKeyOwner(result.key.referenceId);
    if (!owner || owner.banned || !owner.apiAccess) {
        return c.json({ success: false, error: "API access is not enabled for this key's owner" }, 401);
    }

    c.set("user", owner as unknown as NonNullable<AppEnv["Variables"]["user"]>);
    c.set("session", null);
    c.set("apiKey", {
        id: result.key.id,
        name: result.key.name,
        userId: owner.id,
        permissions: result.key.permissions ?? null,
        hourlyLimit: result.key.rateLimitMax ?? API_KEY_HOURLY_LIMIT,
    });

    await next();
});

export const betterAuthMiddleware = createMiddleware<AppEnv>(async (c, next) => {
    if (c.req.header("x-api-key")) {
        return resolveApiKey(c, next);
    }

    c.set("apiKey", null);

    const session = await auth.api.getSession({ headers: c.req.raw.headers });
    if (!session) {
        c.set("user", null);
        c.set("session", null);
        await next();
        return;
    }
    c.set("user", session.user);
    c.set("session", session.session);

    await next();
});

export const hasAccessAuthMiddleware = (checkFn: AuthCheckFn = isAuthenticated) =>
    createMiddleware<AppEnv>(async (c, next) => {
        const user = c.get("user");
        const session = c.get("session");
        const apiKey = c.get("apiKey");

        if (!user || (!session && !apiKey)) {
            return c.json({ success: false, error: "Unauthorized" }, 401);
        }

        // A key is never more powerful than its owner: its scope is checked here, the owner's role below.
        if (apiKey) {
            if (maxPermLevel(apiKey.permissions?.jpa) < permLevel(checkFn.perm)) {
                return c.json({ success: false, error: `API key is missing the required scope: ${checkFn.perm}` }, 403);
            }
        }

        const authResult = await checkFn(user.id);
        if (!authResult.success) {
            return c.json({ success: false, error: "Unauthorized" }, 401);
        }

        await next();
    });
