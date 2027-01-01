import { describeRoute } from "@/lib/http/openapi";
import { findStrikeClan, getPublicStrikes, getStrikeClans } from "@/lib/strikes/board";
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

const ClansData = z4.object({
    clans: z4.array(
        z4.object({
            tag: z4.string(),
            code: z4.string(),
            name: z4.string().nullable(),
            badge: z4.string().nullable(),
            withStrikes: z4.number(),
            atLimit: z4.number(),
        }),
    ),
});

const MemberSchema = z4.object({ name: z4.string(), image: z4.string().nullable(), role: z4.string().nullable() }).nullable();

const StrikesData = z4.object({
    strikes: z4.object({
        kickAt: z4.number(),
        rules: z4.array(z4.object({ label: z4.string(), points: z4.number() })),
        reduceDays: z4.array(z4.number()),
        resetMonths: z4.number(),
        updatedAt: z4.string().nullable(),
        players: z4.array(
            z4.object({
                tag: z4.string(),
                name: z4.string(),
                townHall: z4.number().nullable(),
                member: MemberSchema,
                total: z4.number(),
                entries: z4.array(z4.object({ points: z4.number(), reason: z4.string(), context: z4.string().nullable(), at: z4.string() })),
            }),
        ),
        notice: z4
            .object({
                at: z4.string(),
                endsAt: z4.string(),
                note: z4.string().nullable(),
                items: z4.array(
                    z4.object({
                        name: z4.string(),
                        townHall: z4.number().nullable(),
                        member: MemberSchema,
                        kind: z4.enum(["donations", "attacks"]),
                        value: z4.number(),
                        target: z4.number(),
                    }),
                ),
            })
            .nullable(),
    }),
});

app.get(
    "/clans",
    describeRoute({
        operationId: "getStrikeClans",
        role: "Public",
        security: [],
        description: "Lists the family clans with how many members have strikes or reached the kick limit.",
        tags: ["strikes"],
        responses: { 200: ok("Clans.", ClansData), 500: error("Server error.") },
    }),
    async (c) => {
        try {
            return c.json({ success: true, data: { clans: await getStrikeClans() } });
        } catch (e) {
            Sentry.captureException(e);
            return c.json({ success: false, error: "Failed to fetch clans" }, 500);
        }
    },
);

app.get(
    "/:tag",
    describeRoute({
        operationId: "getClanStrikes",
        role: "Public",
        security: [],
        description: "A clan's current strikes, highest first, with its strike rules and the latest notice still running.",
        tags: ["strikes"],
        responses: { 200: ok("The strike log.", StrikesData), 404: error("Not a family clan."), 500: error("Server error.") },
    }),
    zValidator("param", z4.object({ tag: z4.string().min(1).max(20).regex(/^#/, "Clan tag must start with #") })),
    async (c) => {
        try {
            const clan = await findStrikeClan(c.req.valid("param").tag);
            if (!clan) return c.json({ success: false, error: "This clan has no strike log" }, 404);
            return c.json({ success: true, data: { strikes: await getPublicStrikes(clan) } });
        } catch (e) {
            Sentry.captureException(e);
            return c.json({ success: false, error: "Failed to fetch strikes" }, 500);
        }
    },
);

export default app;
