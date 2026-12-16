import { metaPageHtml, type MetaCard } from "@/lib/card/page";
import { buildWarCard } from "@/lib/card/war";
import { describeRoute } from "@/lib/openapi";
import type { AppEnv } from "@/lib/types";
import { isFamilyClan, normalizeTag } from "@/lib/war-log";
import * as Sentry from "@sentry/node";
import { Hono, type Context } from "hono";
import { validator as zValidator } from "hono-openapi";
import z4 from "zod/v4";

// Crawlers asking the website for /<path> are sent to /meta/<path>. A 404 falls back to the SPA shell.
const app = new Hono<AppEnv>();

const CACHE = "public, max-age=60";

const respond = (c: Context<AppEnv>, card: MetaCard) => {
    c.header("Cache-Control", CACHE);
    return c.html(metaPageHtml(card));
};

const clanParamSchema = z4.object({ clan: z4.string().regex(/^#?[0-9A-Za-z]{3,15}$/, "Invalid clan tag") });
const warLogQuerySchema = z4.object({ war: z4.coerce.number().int().min(1).optional() });
app.get(
    "/wars/log/:clan",
    describeRoute({
        operationId: "getWarLogMeta",
        role: "Public",
        security: [],
        description: "Link-preview page for /wars/log/:clan (and ?war=), with the war card as Discord's component embed.",
        tags: ["meta"],
        hide: true,
    }),
    zValidator("param", clanParamSchema),
    zValidator("query", warLogQuerySchema),
    async (c) => {
        const tag = normalizeTag(c.req.valid("param").clan);
        try {
            if (!(await isFamilyClan(tag))) return c.json({ success: false, error: "Not a family clan" }, 404);
            return respond(c, await buildWarCard(tag, c.req.valid("query").war));
        } catch (error) {
            Sentry.captureException(error);
            return c.json({ success: false, error: "Failed to build the war card" }, 500);
        }
    },
);

export default app;
