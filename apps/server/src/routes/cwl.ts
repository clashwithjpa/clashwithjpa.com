import { cocErrorStatus } from "@/lib/coc";
import { getCwlMonitor, getCwlMonitorClan } from "@/lib/cwl/monitor";
import { describeRoute } from "@/lib/http/openapi";
import { ErrorResponseSchema, SuccessResponseSchema, type AppEnv } from "@/lib/types";
import * as Sentry from "@sentry/node";
import { Hono } from "hono";
import { resolver, validator as zValidator } from "hono-openapi";
import z4 from "zod/v4";

const app = new Hono<AppEnv>();

const error = (description: string) => ({ description, content: { "application/json": { schema: resolver(ErrorResponseSchema) } } });
const ok = <T extends z4.ZodType>(description: string, data: T) => ({
    description,
    content: { "application/json": { schema: resolver(SuccessResponseSchema(data)) } },
});

const SideSchema = z4.object({
    tag: z4.string(),
    name: z4.string(),
    badge: z4.string(),
    stars: z4.number(),
    destruction: z4.number(),
    attacks: z4.number(),
    townHalls: z4.array(z4.object({ level: z4.number(), count: z4.number() })),
});

const ZoneSchema = z4.enum(["up", "down"]).nullable();

const ClanSchema = z4.object({
    tag: z4.string(),
    name: z4.string(),
    badge: z4.string().nullable(),
    league: z4.string(),
    status: z4.enum(["inWar", "preparation", "waiting", "ended", "idle", "unknown"]),
    day: z4.number().nullable(),
    days: z4.array(
        z4
            .object({
                state: z4.string(),
                startTime: z4.string(),
                endTime: z4.string(),
                size: z4.number(),
                clan: SideSchema,
                opponent: SideSchema,
                result: z4.enum(["win", "lose", "tie"]).nullable(),
            })
            .nullable(),
    ),
    place: z4.number().nullable(),
    stars: z4.number(),
    zone: ZoneSchema,
    groupSize: z4.number(),
});

const MonitorData = z4.object({ season: z4.string().nullable(), checkedAt: z4.string(), clans: z4.array(ClanSchema) });

const MonitorClanData = z4.object({
    season: z4.string().nullable(),
    checkedAt: z4.string(),
    clan: ClanSchema.extend({
        standings: z4.array(
            z4.object({
                tag: z4.string(),
                name: z4.string(),
                badge: z4.string(),
                place: z4.number().nullable(),
                stars: z4.number(),
                destruction: z4.number(),
                zone: ZoneSchema,
            }),
        ),
        lineups: z4.array(
            z4.array(
                z4.object({
                    tag: z4.string(),
                    name: z4.string(),
                    townHall: z4.number(),
                    position: z4.number(),
                    attack: z4.object({ stars: z4.number(), destruction: z4.number() }).nullable(),
                }),
            ),
        ),
    }),
});

app.get(
    "/",
    describeRoute({
        operationId: "getCwlMonitor",
        role: "Public",
        security: [],
        description:
            "Every clan playing CWL for us this month, with its league war for each day and its place in the group. `day` is the one being fought or prepared, counted from 1.",
        tags: ["cwl"],
        responses: { 200: ok("The clans.", MonitorData), 500: error("Server error.") },
    }),
    async (c) => {
        try {
            return c.json({ success: true, data: await getCwlMonitor() });
        } catch (e) {
            Sentry.captureException(e);
            return c.json({ success: false, error: "Failed to fetch CWL" }, cocErrorStatus(e));
        }
    },
);

app.get(
    "/:tag",
    describeRoute({
        operationId: "getCwlMonitorClan",
        role: "Public",
        security: [],
        description: "One clan's CWL, with the group's standings and its own line-up for each day.",
        tags: ["cwl"],
        responses: { 200: ok("The clan.", MonitorClanData), 404: error("Not playing CWL for us this month."), 500: error("Server error.") },
    }),
    zValidator("param", z4.object({ tag: z4.string().min(1).max(20).regex(/^#/, "Clan tag must start with #") })),
    async (c) => {
        try {
            const data = await getCwlMonitorClan(c.req.valid("param").tag);
            if (!data) return c.json({ success: false, error: "This clan isn't playing CWL for us this month" }, 404);
            return c.json({ success: true, data });
        } catch (e) {
            Sentry.captureException(e);
            return c.json({ success: false, error: "Failed to fetch CWL" }, cocErrorStatus(e));
        }
    },
);

export default app;
