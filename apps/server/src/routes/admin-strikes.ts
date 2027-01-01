import { diffFields, entity, logAction, userEntity } from "@/lib/audit";
import { isManager } from "@/lib/auth/functions";
import { validNotes } from "@/lib/community/links";
import { hasAccessAuthMiddleware } from "@/lib/http/middlewares";
import { describeRoute } from "@/lib/http/openapi";
import { findStrikeClan, getBoard, ownersOf } from "@/lib/strikes/board";
import { getConfig } from "@/lib/strikes/ledger";
import { clearStrikes, NothingToPostError, postNotice, postStrikes, removeStrike, saveConfig, sendPost, skipSuggestions } from "@/lib/strikes/post";
import { STRIKE_CHECKS } from "@/lib/strikes/rules";
import { ErrorResponseSchema, rowId, SuccessResponseSchema, type AppEnv } from "@/lib/types";
import { gameTag } from "@repo/clashofclans-api";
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
const errors = { 401: error("Unauthorized."), 404: error("Not found."), 500: error("Server error.") };

const points = z4.number().multipleOf(0.5).min(-20).max(20);
const tagParam = z4.object({ tag: z4.string().min(1).max(20).regex(/^#/, "Clan tag must start with #") });
const idParam = tagParam.extend({ id: rowId });
const playerTag = z4.string().min(2).max(20).regex(/^#/, "Player tag must start with #").overwrite(gameTag);
const note = z4.string().trim().max(500).refine(validNotes, "Use only bold, italics and simple lists in the note.").nullable().default(null);

const PersonSchema = z4.object({
    tag: z4.string(),
    name: z4.string(),
    townHall: z4.number().nullable(),
    owner: z4
        .object({
            id: z4.string().nullable(),
            discordId: z4.string(),
            name: z4.string().nullable(),
            image: z4.string().nullable(),
            role: z4.string().nullable(),
        })
        .nullable(),
});
const RuleSchema = z4.object({
    id: z4.string().min(1).max(40),
    label: z4.string().trim().min(1).max(100),
    points: points.refine((n) => n !== 0, "Points can't be 0"),
    check: z4.enum(STRIKE_CHECKS).nullable(),
    target: z4.number().int().min(1).nullable(),
});
const ConfigSchema = z4.object({
    kickAt: z4.number().multipleOf(0.5).min(0.5).max(100),
    rules: z4.array(RuleSchema).max(60),
    reduceDays: z4.array(z4.number().int().min(1).max(28)).max(4),
    resetMonths: z4.number().int().min(0).max(12),
});
const DiscordState = z4.enum(["off", "sending", "sent", "failed"]);

const SuggestionsSchema = z4.array(
    z4.object({
        id: z4.string(),
        kind: z4.enum(["war", "raid", "season", "games"]),
        title: z4.string(),
        at: z4.string(),
        items: z4.array(
            z4.object({ key: z4.string(), player: PersonSchema, points: z4.number(), reason: z4.string(), detail: z4.string().nullable() }),
        ),
    }),
);

const BoardData = z4.object({
    clan: z4.object({ tag: z4.string(), code: z4.string(), name: z4.string().nullable(), hasChannel: z4.boolean() }),
    config: ConfigSchema.extend({ saved: z4.boolean() }),
    autoRules: z4.array(RuleSchema),
    suggestions: SuggestionsSchema,
    skipped: SuggestionsSchema,
    players: z4.array(
        PersonSchema.extend({
            total: z4.number(),
            entries: z4.array(
                z4.object({
                    id: z4.number(),
                    points: z4.number(),
                    reason: z4.string(),
                    context: z4.string().nullable(),
                    at: z4.string(),
                    automatic: z4.boolean(),
                }),
            ),
        }),
    ),
    season: z4.object({
        endsAt: z4.string(),
        asOf: z4.string().nullable(),
        donations: z4.number(),
        attacks: z4.number(),
        members: z4.array(PersonSchema.extend({ donations: z4.number(), attacks: z4.number().nullable(), isNew: z4.boolean() })),
    }),
    unsent: z4.array(
        z4.object({ id: z4.number(), kind: z4.enum(["strikes", "notice"]), error: z4.string().nullable(), players: z4.array(z4.string()) }),
    ),
});
const PostedData = z4.object({ added: z4.number(), discord: DiscordState, discordError: z4.string().nullable() });
const DoneData = z4.object({ done: z4.boolean() });

app.get(
    "/:tag",
    hasAccessAuthMiddleware(isManager),
    describeRoute({
        operationId: "getStrikeBoard",
        role: "Manager",
        description:
            "Everything a leader needs for a clan's strikes: suggestions from wars, raids and requirements, current strikes, season progress and posts Discord didn't get.",
        tags: ["admin"],
        responses: { 200: ok("The board.", BoardData), ...errors },
    }),
    zValidator("param", tagParam),
    async (c) => {
        try {
            const clan = await findStrikeClan(c.req.valid("param").tag);
            if (!clan) return c.json({ success: false, error: "Clan not found" }, 404);
            return c.json({ success: true, data: await getBoard(clan) });
        } catch (e) {
            Sentry.captureException(e);
            return c.json({ success: false, error: "Failed to load strikes" }, 500);
        }
    },
);

app.post(
    "/:tag/posts",
    hasAccessAuthMiddleware(isManager),
    describeRoute({
        operationId: "postStrikes",
        role: "Manager",
        description:
            "Adds strikes (or takes some off, with negative points), shows them on the public page and posts them to the clan's strike log channel.",
        tags: ["admin"],
        responses: { 200: ok("Posted.", PostedData), 409: error("Already posted."), ...errors },
    }),
    zValidator("param", tagParam),
    zValidator(
        "json",
        z4.object({
            entries: z4
                .array(
                    z4.object({
                        key: z4.string().max(120).optional(),
                        playerTag,
                        playerName: z4.string().trim().min(1).max(50),
                        points: points.refine((n) => n !== 0, "Points can't be 0"),
                        reason: z4.string().trim().min(1).max(100),
                        context: z4.string().trim().max(120).nullable().optional(),
                    }),
                )
                .min(1)
                .max(200),
            note,
            notify: z4.boolean(),
        }),
    ),
    async (c) => {
        try {
            const clan = await findStrikeClan(c.req.valid("param").tag);
            if (!clan) return c.json({ success: false, error: "Clan not found" }, 404);
            const { entries, note, notify } = c.req.valid("json");
            const { postId, added, players } = await postStrikes(clan, { entries, note, userId: c.get("user")!.id });
            const owners = await ownersOf(players.map((p) => p.tag));
            logAction(c, {
                action: "strike.post",
                targetType: "strike",
                targetId: postId,
                subjects: [entity("clan", clan.cocClanTag, "clan")],
                items: players.map((p) => {
                    const owner = owners.get(p.tag);
                    return {
                        entity: entity("coc_account", p.tag),
                        owner: owner && userEntity({ discordId: owner.discordId }),
                        changes: [{ field: "strikes", before: p.before, after: p.after }],
                    };
                }),
                metadata: { count: added, players: players.map((p) => p.name) },
            });
            const outcome = notify ? await sendPost(clan, postId) : null;
            return c.json({ success: true, data: { added, discord: outcome?.state ?? "off", discordError: outcome?.error ?? null } });
        } catch (e) {
            if (e instanceof NothingToPostError) return c.json({ success: false, error: "Somebody already posted these" }, 409);
            Sentry.captureException(e);
            return c.json({ success: false, error: "Failed to post strikes" }, 500);
        }
    },
);

app.post(
    "/:tag/notices",
    hasAccessAuthMiddleware(isManager),
    describeRoute({
        operationId: "postStrikeNotice",
        role: "Manager",
        description: "Warns members who are behind on this season's requirements. Gives no strikes.",
        tags: ["admin"],
        responses: { 200: ok("Posted.", PostedData), 409: error("Nobody is behind."), ...errors },
    }),
    zValidator("param", tagParam),
    zValidator("json", z4.object({ playerTags: z4.array(playerTag).min(1).max(50), half: z4.boolean(), note, notify: z4.boolean() })),
    async (c) => {
        try {
            const clan = await findStrikeClan(c.req.valid("param").tag);
            if (!clan) return c.json({ success: false, error: "Clan not found" }, 404);
            const { notify, ...input } = c.req.valid("json");
            const { postId, players } = await postNotice(clan, { ...input, userId: c.get("user")!.id });
            logAction(c, {
                action: "strike.notice",
                targetType: "strike",
                targetId: postId,
                subjects: [entity("clan", clan.cocClanTag, "clan")],
                items: players.map((p) => ({ entity: entity("coc_account", p.tag) })),
                metadata: { count: players.length, players: players.map((p) => p.name) },
            });
            const outcome = notify ? await sendPost(clan, postId) : null;
            return c.json({ success: true, data: { added: players.length, discord: outcome?.state ?? "off", discordError: outcome?.error ?? null } });
        } catch (e) {
            if (e instanceof NothingToPostError) return c.json({ success: false, error: "Everyone you picked has caught up" }, 409);
            Sentry.captureException(e);
            return c.json({ success: false, error: "Failed to post the notice" }, 500);
        }
    },
);

app.post(
    "/:tag/posts/:id/send",
    hasAccessAuthMiddleware(isManager),
    describeRoute({
        operationId: "sendStrikePost",
        role: "Manager",
        description: "Sends a saved post to Discord, when it failed or was left out the first time.",
        tags: ["admin"],
        responses: { 200: ok("Result.", PostedData), 409: error("Already sent."), ...errors },
    }),
    zValidator("param", idParam),
    async (c) => {
        try {
            const clan = await findStrikeClan(c.req.valid("param").tag);
            if (!clan) return c.json({ success: false, error: "Clan not found" }, 404);
            const outcome = await sendPost(clan, c.req.valid("param").id);
            if (!outcome) return c.json({ success: false, error: "It's already on Discord" }, 409);
            return c.json({ success: true, data: { added: 0, discord: outcome.state, discordError: outcome.error } });
        } catch (e) {
            Sentry.captureException(e);
            return c.json({ success: false, error: "Failed to send the post" }, 500);
        }
    },
);

app.post(
    "/:tag/skips",
    hasAccessAuthMiddleware(isManager),
    describeRoute({
        operationId: "skipStrikeSuggestions",
        role: "Manager",
        description: "Hides suggestions that don't deserve a strike, or brings them back.",
        tags: ["admin"],
        responses: { 200: ok("Done.", DoneData), ...errors },
    }),
    zValidator("param", tagParam),
    zValidator("json", z4.object({ keys: z4.array(z4.string().min(1).max(120)).min(1).max(200), skip: z4.boolean() })),
    async (c) => {
        try {
            const clan = await findStrikeClan(c.req.valid("param").tag);
            if (!clan) return c.json({ success: false, error: "Clan not found" }, 404);
            const { keys, skip } = c.req.valid("json");
            await skipSuggestions(clan.cocClanTag, keys, skip);
            logAction(c, {
                action: skip ? "strike.skip" : "strike.unskip",
                targetType: "strike",
                subjects: [entity("clan", clan.cocClanTag, "clan")],
                metadata: { count: keys.length },
            });
            return c.json({ success: true, data: { done: true } });
        } catch (e) {
            Sentry.captureException(e);
            return c.json({ success: false, error: "Failed to update the suggestions" }, 500);
        }
    },
);

app.delete(
    "/:tag/entries",
    hasAccessAuthMiddleware(isManager),
    describeRoute({
        operationId: "clearStrikes",
        role: "Manager",
        description: "Puts everyone in a clan back to zero strikes.",
        tags: ["admin"],
        responses: { 200: ok("How many players had strikes.", z4.object({ cleared: z4.number() })), ...errors },
    }),
    zValidator("param", tagParam),
    async (c) => {
        try {
            const clan = await findStrikeClan(c.req.valid("param").tag);
            if (!clan) return c.json({ success: false, error: "Clan not found" }, 404);
            const cleared = await clearStrikes(clan.cocClanTag);
            if (cleared) {
                logAction(c, {
                    action: "strike.clear",
                    targetType: "strike",
                    subjects: [entity("clan", clan.cocClanTag, "clan")],
                    metadata: { count: cleared },
                });
            }
            return c.json({ success: true, data: { cleared } });
        } catch (e) {
            Sentry.captureException(e);
            return c.json({ success: false, error: "Failed to clear the strikes" }, 500);
        }
    },
);

app.delete(
    "/:tag/entries/:id",
    hasAccessAuthMiddleware(isManager),
    describeRoute({
        operationId: "removeStrike",
        role: "Manager",
        description: "Deletes one strike that was given by mistake.",
        tags: ["admin"],
        responses: { 200: ok("Removed.", z4.object({ total: z4.number() })), ...errors },
    }),
    zValidator("param", idParam),
    async (c) => {
        try {
            const clan = await findStrikeClan(c.req.valid("param").tag);
            if (!clan) return c.json({ success: false, error: "Clan not found" }, 404);
            const removed = await removeStrike(clan.cocClanTag, c.req.valid("param").id);
            if (!removed) return c.json({ success: false, error: "That strike is already gone" }, 404);
            const { row, total } = removed;
            logAction(c, {
                action: "strike.remove",
                targetType: "strike",
                targetId: row.id,
                subjects: [entity("coc_account", row.playerTag, "account"), entity("clan", clan.cocClanTag, "clan")],
                changes: [
                    { field: "points", before: row.points },
                    { field: "reason", before: row.reason },
                ],
                metadata: { player: row.playerName },
            });
            return c.json({ success: true, data: { total } });
        } catch (e) {
            Sentry.captureException(e);
            return c.json({ success: false, error: "Failed to remove the strike" }, 500);
        }
    },
);

app.put(
    "/:tag/config",
    hasAccessAuthMiddleware(isManager),
    describeRoute({
        operationId: "updateStrikeConfig",
        role: "Manager",
        description: "Sets a clan's strike rules, kick limit and when strikes come off. The same can be saved for more clans at once.",
        tags: ["admin"],
        responses: { 200: ok("Saved.", DoneData), ...errors },
    }),
    zValidator("param", tagParam),
    zValidator("json", ConfigSchema.extend({ copyTo: z4.array(tagParam.shape.tag).max(100).default([]) })),
    async (c) => {
        try {
            const { copyTo, ...next } = c.req.valid("json");
            const clans = await Promise.all([c.req.valid("param").tag, ...copyTo].map(findStrikeClan));
            const tags = [...new Set(clans.flatMap((clan) => clan?.cocClanTag ?? []))];
            if (clans.includes(null)) return c.json({ success: false, error: "Clan not found" }, 404);
            const before = await Promise.all(tags.map(getConfig));
            await saveConfig(tags, next);
            const flat = (config: typeof next) => ({
                kickAt: config.kickAt,
                reduceDays: config.reduceDays.map(String),
                resetMonths: config.resetMonths,
                strikeRules: config.rules.map((r) => `${r.label}: ${r.points}`),
            });
            for (const [i, tag] of tags.entries()) {
                logAction(c, {
                    action: "strike.rules",
                    targetType: "strike",
                    subjects: [entity("clan", tag, "clan")],
                    changes: diffFields(flat(before[i]!), flat(next), ["kickAt", "reduceDays", "resetMonths", "strikeRules"]),
                    onlyIfChanged: true,
                });
            }
            return c.json({ success: true, data: { done: true } });
        } catch (e) {
            Sentry.captureException(e);
            return c.json({ success: false, error: "Failed to save the rules" }, 500);
        }
    },
);

export default app;
