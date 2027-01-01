import { buildPostCard } from "@/lib/card/community";
import { metaPageHtml, type MetaCard } from "@/lib/card/page";
import { buildWarCard } from "@/lib/card/war";
import { isFamilyClan, normalizeTag } from "@/lib/coc/war-log";
import { id } from "@/lib/community/http";
import { describeRoute } from "@/lib/http/openapi";
import type { AppEnv } from "@/lib/types";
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

app.get(
    "/dashboard/community",
    describeRoute({
        operationId: "getCommunityPostMeta",
        role: "Public",
        security: [],
        description: "Link-preview page for /dashboard/community?post=, with the post card as Discord's component embed.",
        tags: ["meta"],
        hide: true,
    }),
    // Caddy only falls back to the SPA shell on a 404, so a missing or broken id must not be a 400.
    zValidator("query", z4.object({ post: id.optional().catch(undefined) })),
    async (c) => {
        try {
            const { post } = c.req.valid("query");
            const card = post ? await buildPostCard(post) : null;
            return card ? respond(c, card) : c.json({ success: false, error: "Post unavailable" }, 404);
        } catch (error) {
            Sentry.captureException(error);
            return c.json({ success: false, error: "Failed to build the post card" }, 500);
        }
    },
);

export default app;
