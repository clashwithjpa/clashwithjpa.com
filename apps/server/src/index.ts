import { createHash } from "crypto";
import { isApiKeyAllowedPath } from "@/lib/api-access";
import { apiUsageMiddleware } from "@/lib/api-usage";
import { config } from "@/lib/config";
import { startCwlPingScheduler } from "@/lib/cwl-ping";
import { betterAuthMiddleware } from "@/lib/middlewares";
import { describeRoute } from "@/lib/openapi";
import { getCachedSettings } from "@/lib/settings-cache";
import { ErrorResponseSchema, SuccessResponseSchema, type AppEnv } from "@/lib/types";
import { startWarTracker } from "@/lib/war-log";
import { serve } from "@hono/node-server";
import { auth } from "@lib/auth";
import { Scalar } from "@scalar/hono-api-reference";
import * as Sentry from "@sentry/node";
import "dotenv/config";
import { Hono } from "hono";
import { openAPIRouteHandler, resolver } from "hono-openapi";
import { rateLimiter, type Store } from "hono-rate-limiter";
import { every } from "hono/combine";
import { compress } from "hono/compress";
import { contextStorage } from "hono/context-storage";
import { cors } from "hono/cors";
import { csrf } from "hono/csrf";
import { createMiddleware } from "hono/factory";
import { HTTPException } from "hono/http-exception";
import { logger } from "hono/logger";
import { requestId } from "hono/request-id";
import RedisClient from "ioredis";
import { RedisStore, type RedisReply } from "rate-limit-redis";
import z4 from "zod/v4";
import admin from "./routes/admin";
import analytics from "./routes/analytics";
import apiKeys from "./routes/api-keys";
import coc from "./routes/coc";
import manage from "./routes/manage";
import meta from "./routes/meta";
import upload from "./routes/upload";
import user from "./routes/user";
import warLog from "./routes/war-log";

const client = new RedisClient(config.JPA_REDIS_URL);

const app = new Hono<AppEnv>();

const csrfMiddleware = csrf({
    origin: [config.JPA_AUTH_URL, config.JPA_APP_URL],
});

// An `x-api-key` request carries no ambient cookie to forge, and machine clients send no Origin, so CSRF doesn't apply.
const conditionalCsrf = createMiddleware<AppEnv>(async (c, next) => {
    if (c.req.header("x-api-key")) return next();
    return csrfMiddleware(c, next);
});

app.use(
    "*",
    every(
        logger(),
        cors({
            origin: [config.JPA_AUTH_URL, config.JPA_APP_URL],
            allowHeaders: ["Content-Type", "Authorization", "x-api-key", "x-request-id", "x-visitor-id"],
            exposeHeaders: ["Content-Length"],
            maxAge: 600,
            credentials: true,
        }),
        conditionalCsrf,

        requestId(),

        // Lets the better-auth hooks, which have no Hono context, reach the current request.
        contextStorage(),

        betterAuthMiddleware,

        apiUsageMiddleware,

        rateLimiter({
            windowMs: 1 * 60 * 1000,
            limit: 120,
            skip: (c) => {
                // Better Auth rate-limits /api/auth/* itself.
                if (c.req.path.startsWith("/api/auth/")) return true;
                return config.NODE_ENV === "development" && c.req.header("origin") === config.JPA_APP_URL;
            },
            keyGenerator: (c) => {
                // Per key, not per IP, so bots behind one NAT don't starve each other. Hashed because the raw key must never reach Redis.
                const apiKey = c.req.header("x-api-key");
                if (apiKey) return `apikey:${createHash("sha256").update(apiKey).digest("hex").slice(0, 32)}`;
                // The last resort is one shared bucket, so leaving the headers out can't escape the limiter.
                const cf = c.req.header("cf-connecting-ip");
                if (cf) return cf;
                const xff = c.req.header("x-forwarded-for");
                if (xff) return xff.split(",")[0]!.trim();
                return c.req.header("x-real-ip") ?? "unknown";
            },
            store: new RedisStore({
                sendCommand: (command: string, ...args: string[]) => client.call(command, ...args) as Promise<RedisReply>,
            }) as unknown as Store, // Type assertion to fix typescript error (https://honohub.dev/docs/rate-limiter/troubleshooting#solution)
        }),

        compress(),
    ),
);

app.onError((err, c) => {
    Sentry.captureException(err);
    if (err instanceof HTTPException) {
        return err.getResponse();
    }
    return c.json({ success: false, error: "Internal server error" }, 500);
});

app.on(["POST", "GET"], "/api/auth/*", (c) => {
    return auth.handler(c.req.raw);
});

const getRulesData = z4.object({
    rules: z4.string().nullable(),
});
app.get(
    "/rules",
    describeRoute({
        operationId: "getRules",
        role: "Public",
        security: [],
        description: "Fetches the current rules content.",
        tags: ["root"],
        responses: {
            200: {
                description: "Successful response with the rules content.",
                content: {
                    "application/json": {
                        schema: resolver(SuccessResponseSchema(getRulesData)),
                    },
                },
            },
            500: {
                description: "Server error response when fetching rules fails.",
                content: {
                    "application/json": {
                        schema: resolver(ErrorResponseSchema),
                    },
                },
            },
        },
    }),
    async (c) => {
        try {
            const settings = await getCachedSettings();
            return c.json({
                success: true,
                data: { rules: settings?.rulesContent ?? null },
            });
        } catch (error) {
            Sentry.captureException(error);
            return c.json({ success: false, error: "Failed to fetch rules" }, 500);
        }
    },
);

const getPrivacyData = z4.object({
    privacy: z4.string().nullable(),
});
app.get(
    "/privacy",
    describeRoute({
        operationId: "getPrivacy",
        role: "Public",
        security: [],
        description: "Fetches the current privacy policy content.",
        tags: ["root"],
        responses: {
            200: {
                description: "Successful response with the privacy policy content.",
                content: {
                    "application/json": {
                        schema: resolver(SuccessResponseSchema(getPrivacyData)),
                    },
                },
            },
            500: {
                description: "Server error response when fetching the privacy policy fails.",
                content: {
                    "application/json": {
                        schema: resolver(ErrorResponseSchema),
                    },
                },
            },
        },
    }),
    async (c) => {
        try {
            const settings = await getCachedSettings();
            return c.json({
                success: true,
                data: { privacy: settings?.privacyContent ?? null },
            });
        } catch (error) {
            Sentry.captureException(error);
            return c.json({ success: false, error: "Failed to fetch the privacy policy" }, 500);
        }
    },
);

app.route("/coc/war-log", warLog);
app.route("/coc", coc);
app.route("/admin", admin);
app.route("/analytics", analytics);
app.route("/manage", manage);
app.route("/meta", meta);
app.route("/user", user);
app.route("/upload", upload);
app.route("/api-keys", apiKeys);

const OPENAPI_METHODS = ["get", "put", "post", "delete", "options", "head", "patch", "trace"] as const;

const SESSION_ONLY_BADGE = { name: "Session only", color: "#f97316" };

const PROD_SERVER = { url: "https://api.clashwithjpa.com", description: "Production Server" };
const DEV_SERVERS = [{ url: "http://localhost:3000", description: "Local Server" }, PROD_SERVER];

const PUBLIC_DOC_DESCRIPTION =
    "Public API for ClashWithJPA. Authenticate with an `x-api-key` header. Keys are issued from your dashboard at https://clashwithjpa.com/dashboard/api-keys, and each one carries its own scopes. The badge on an operation is the level it requires.";

const docDescription = config.NODE_ENV === "production" ? PUBLIC_DOC_DESCRIPTION : "";

const baseOpenAPIHandler = openAPIRouteHandler(app, {
    documentation: {
        info: {
            title: "ClashWithJPA API",
            version: "1.0.0",
        },
        servers: DEV_SERVERS,
        externalDocs: {
            url: "/api/auth/reference",
            description: "Better Auth Reference",
        },
    },
});

// Production publishes only what an API key can reach. Development keeps the full document for the generated client.
app.get("/openapi.json", async (c) => {
    const res = await baseOpenAPIHandler(c, async () => {});
    if (!res) return c.json({ success: false, error: "Failed to build the OpenAPI document" }, 500);

    const doc = (await res.json()) as {
        info: { description?: string };
        paths?: Record<string, Record<string, { security?: unknown[]; "x-badges"?: { name: string }[] }>>;
        servers?: unknown[];
        components?: Record<string, unknown>;
        security?: unknown[];
        externalDocs?: unknown;
    };

    // Scalar offers every declared scheme as a login option, even one no operation uses, so `session_token` is dev-only.
    doc.components = {
        ...(doc.components ?? {}),
        securitySchemes: {
            "x-api-key": { type: "apiKey", in: "header", name: "x-api-key" },
            ...(config.NODE_ENV !== "production" ? { session_token: { type: "apiKey", in: "cookie", name: "jpa.session_token" } } : {}),
        },
    };
    doc.security = [{ "x-api-key": [] }];

    if (config.NODE_ENV === "production") {
        doc.info.description = PUBLIC_DOC_DESCRIPTION;
        doc.servers = [PROD_SERVER];
        doc.paths = Object.fromEntries(Object.entries(doc.paths ?? {}).filter(([path]) => isApiKeyAllowedPath(path)));
        delete doc.externalDocs;
    }

    for (const [path, item] of Object.entries(doc.paths ?? {})) {
        if (isApiKeyAllowedPath(path)) continue;
        for (const method of OPENAPI_METHODS) {
            const operation = item[method];
            if (!operation) continue;
            // A route declaring `security: []` takes no credentials at all; leave it.
            if (operation.security?.length === 0) continue;
            operation.security = [{ session_token: [] }];
            const badges = operation["x-badges"] ?? [];
            operation["x-badges"] = [...badges.filter((b) => b.name !== SESSION_ONLY_BADGE.name), SESSION_ONLY_BADGE];
        }
    }

    return c.json(doc);
});

// Has to stay the last `/` registration, since Hono serves whichever handler matched first.
app.get(
    "/",
    Scalar(() => {
        return {
            pageTitle: "ClashWithJPA API Documentation",
            url: "/openapi.json",
            theme: "default",
            agent: {
                disabled: true,
            },
            showDeveloperTools: "never",
            authentication: { preferredSecurityScheme: "x-api-key" },
            favicon: "https://avatars.githubusercontent.com/u/154704188?s=200&v=4",
            showOperationId: true,
            metaData: {
                title: "ClashWithJPA API Documentation",
                description: docDescription,
                ogDescription: docDescription,
                ogTitle: "ClashWithJPA API Documentation",
            },
            telemetry: false,
        };
    }),
);

const server = serve({ fetch: app.fetch, port: config.PORT }, (info) => {
    console.log(`Started server: http://localhost:${info.port}`);
});

// As PID 1, Node ignores SIGTERM unless it's handled, so `docker stop` would time out and SIGKILL mid-request.
for (const signal of ["SIGTERM", "SIGINT"] as const) {
    process.once(signal, () => server.close(() => process.exit(0)));
}

startCwlPingScheduler();
startWarTracker();

export default app;
