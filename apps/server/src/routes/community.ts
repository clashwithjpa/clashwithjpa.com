import { logAction } from "@/lib/audit";
import { isReviewer } from "@/lib/auth/functions";
import { fetchGif, gifSource } from "@/lib/community/gif";
import {
    actor,
    endpoint,
    fail,
    id,
    moderation,
    path,
    published,
    reviewCounts,
    reviewer,
    reviewStatus,
    revision,
    saved,
    smallBody,
    verified,
    withPublishedPost,
} from "@/lib/community/http";
import {
    armySchema,
    dataVersion,
    gameLink,
    kinds,
    parserVersion,
    parseShareLink,
    previewSchema,
    storedArmy,
    validNotes,
} from "@/lib/community/links";
import { discardImages, readScreenshot, screenshotUsage, uploadScreenshot } from "@/lib/community/media";
import { db } from "@/lib/db";
import {
    communityLike as likes,
    communityCommentReport as commentReports,
    communityComment as postComments,
    communityPost as posts,
    reportReasons,
    communityReport as reports,
    user,
} from "@/lib/db/schema";
import { describeRoute } from "@/lib/http/openapi";
import type { AppEnv } from "@/lib/types";
import { and, asc, count, desc, eq, exists, getTableColumns, inArray, isNotNull, isNull, or, sql } from "drizzle-orm";
import { Hono, type Context } from "hono";
import { validator } from "hono-openapi";
import { bodyLimit } from "hono/body-limit";
import { HTTPException } from "hono/http-exception";
import z from "zod/v4";
import comments from "./community-comments";

const app = new Hono<AppEnv>();
const link = z.string().trim().max(2048);
const reason = z.enum(reportReasons);
const postSchema = previewSchema.extend({
    id: z.number(),
    revision,
    title: z.string(),
    notesMarkdown: z.string(),
    createdAt: z.string(),
    updatedAt: z.string(),
    visibility: z.enum(["published", "hidden"]),
    author: z.string(),
    authorId: z.string().nullable().describe("Only sent to reviewers"),
    authorImage: z.string().nullable(),
    authorRole: z.string().nullable(),
    mine: z.boolean(),
    pinnedAt: z.string().nullable(),
    likeCount: z.number(),
    liked: z.boolean(),
    commentCount: z.number(),
    reports: z.array(z.object({ reason, postRevision: z.number(), count: z.number() })),
});
const feed = z.object({
    posts: z.array(postSchema),
    cursor: z.string().nullable(),
    newer: z.string().nullable().describe("Cursor for the posts above these, when there are any"),
});
const query = z.object({
    kind: z.enum(kinds).optional(),
    townHall: z.coerce.number().int().min(1).max(99).optional(),
    mine: z.enum(["true", "false"]).optional(),
    sort: z.enum(["newest", "liked"]).optional(),
    search: z
        .string()
        .trim()
        .max(100)
        .refine((value) => !value.includes("\0"))
        .optional(),
    layoutType: z.enum(["HV", "WB"]).optional(),
    cursor: z
        .string()
        .regex(/^\d{13}:[1-9]\d{0,9}(?::\d{1,10})?$/)
        .optional(),
});
const draft = z.strictObject({
    link,
    title: z
        .string()
        .trim()
        .min(1)
        .max(100)
        .refine((value) => !Array.from(value).some((char) => char.charCodeAt(0) < 32)),
    notesMarkdown: z.string().max(4000).default(""),
    townHall: z.number().int().min(1).max(99).nullish(),
    screenshot: z
        .string()
        .min(4)
        .max(6990508)
        .refine((value) => z.base64().safeParse(value).success)
        .optional()
        .describe("Base64-encoded JPEG, PNG or WebP, up to 5 MB"),
});
app.onError((error, c) => {
    if (error instanceof HTTPException) return c.json({ success: false, error: error.message }, error.status);
    throw error;
});
app.use("*", async (c, next) => {
    c.header("Cache-Control", "private, no-store");
    await next();
});
const limit = bodyLimit({ maxSize: 7 * 1024 * 1024, onError: (c) => c.json({ success: false, error: "Screenshot exceeds 5 MB." }, 413) });
const openReport = isNull(reports.resolvedAt);
const reviewQuery = query.extend({ status: reviewStatus });
const hidden = eq(posts.visibility, "hidden");
const reported = exists(
    db
        .select({ id: reports.id })
        .from(reports)
        .where(and(eq(reports.postId, posts.id), openReport)),
);
type Post = typeof posts.$inferSelect;
type Author = { author: string; authorImage: string | null; authorRole: string | null };
function present(row: Post & Author & { liked: boolean; likeCount: number; commentCount: number }, userId: string) {
    const { id, revision, kind, title, notesMarkdown, townHall, layoutType, visibility, author, createdAt, updatedAt } = row;
    return {
        id,
        revision,
        kind,
        title,
        notesMarkdown,
        townHall,
        layoutType,
        visibility,
        author,
        authorImage: row.authorImage,
        authorRole: row.authorRole,
        createdAt: createdAt.toISOString(),
        updatedAt: updatedAt.toISOString(),
        pinnedAt: row.pinnedAt?.toISOString() ?? null,
        liked: row.liked,
        likeCount: row.likeCount,
        commentCount: row.commentCount,
        mine: userId === row.authorUserId,
        link: gameLink(row.armyCode, row.layoutId),
        army: storedArmy(row),
    };
}
const totals = db
    .select({ postId: likes.postId, total: count().as("total") })
    .from(likes)
    .groupBy(likes.postId)
    .as("likes");
const popularity = sql<number>`coalesce(${totals.total},0)::int`;
function selectPosts(userId: string, popular = false) {
    const selection = db
        .select({
            ...getTableColumns(posts),
            author: user.name,
            authorImage: user.image,
            authorRole: user.role,
            likeCount: popular ? popularity : db.$count(likes, eq(likes.postId, posts.id)),
            liked: sql<boolean>`${exists(
                db
                    .select({ id: likes.postId })
                    .from(likes)
                    .where(and(eq(likes.postId, posts.id), eq(likes.userId, userId))),
            )}`,
            commentCount: db.$count(postComments, and(eq(postComments.postId, posts.id), eq(postComments.visibility, "published"))),
        })
        .from(posts)
        .innerJoin(user, eq(posts.authorUserId, user.id));
    return popular ? selection.leftJoin(totals, eq(totals.postId, posts.id)) : selection;
}

const pageSize = 12;
const pinsPerKind = 3;
const place = sql`(${posts.createdAt},${posts.id})`;
type Row = Awaited<ReturnType<typeof selectPosts>>[number];
type Place = { createdAt: Date; id: number };
const cursorOf = ({ createdAt, id }: Place) => `${createdAt.getTime()}:${id}`;
const listed = (row: Row, c: Context<AppEnv>) => ({ ...present(row, actor(c)), authorId: null, reports: [] });
async function beside(c: Context<AppEnv>, kind: Post["kind"], at: Place, side: "newer" | "older") {
    const spot = sql`(${at.createdAt.toISOString()}::timestamptz,${at.id}::integer)`;
    const order = side === "newer" ? asc : desc;
    const found = await selectPosts(actor(c))
        .where(and(published, eq(posts.kind, kind), isNull(posts.pinnedAt), side === "newer" ? sql`${place} > ${spot}` : sql`${place} < ${spot}`))
        .orderBy(order(posts.createdAt), order(posts.id))
        .limit(pageSize + 1);
    const rows = found.slice(0, pageSize);
    const more = found.length > pageSize ? cursorOf(rows.at(-1)!) : null;
    return { rows: side === "newer" ? rows.reverse() : rows, more };
}
async function above(c: Context<AppEnv>, kind: Post["kind"], at: Place) {
    const { rows, more } = await beside(c, kind, at, "newer");
    if (more) return { rows, more };
    const pins = await selectPosts(actor(c))
        .where(and(published, eq(posts.kind, kind), isNotNull(posts.pinnedAt)))
        .orderBy(desc(posts.pinnedAt));
    return { rows: [...pins, ...rows], more };
}
async function list(c: Context<AppEnv>, filters: z.infer<typeof reviewQuery>, review = false) {
    const { kind, townHall, mine, cursor, sort, search, layoutType, status } = filters;
    const popular = sort === "liked";
    const [time = 0, after = 0, score] = cursor?.split(":").map(Number) ?? [];
    if (cursor && (after > 2147483647 || popular !== (score !== undefined) || (score ?? 0) > 2147483647)) fail("Invalid cursor.");
    const older = cursor ? sql`(${posts.createdAt},${posts.id}) < (${new Date(time).toISOString()}::timestamptz,${after}::integer)` : undefined;
    // Even a mixed feed fits all six pins on page one. Later cursors only traverse ordinary posts.
    const page = await selectPosts(actor(c), popular)
        .where(
            and(
                review ? or(status === "reported" ? undefined : hidden, status === "hidden" ? undefined : reported) : published,
                kind && eq(posts.kind, kind),
                layoutType && eq(posts.layoutType, layoutType),
                search
                    ? or(sql`strpos(lower(${posts.title}), lower(${search})) > 0`, sql`strpos(lower(${user.name}), lower(${search})) > 0`)
                    : undefined,
                townHall ? eq(posts.townHall, townHall) : undefined,
                mine === "true" ? eq(posts.authorUserId, actor(c)) : undefined,
                !review && cursor ? isNull(posts.pinnedAt) : undefined,
                popular && cursor ? or(sql`${popularity} < ${score}`, and(sql`${popularity} = ${score}`, older)) : older,
            ),
        )
        .orderBy(
            ...(!review && !cursor ? [sql`${posts.pinnedAt} desc nulls last`] : []),
            ...(popular ? [desc(popularity)] : []),
            desc(posts.createdAt),
            desc(posts.id),
        )
        .limit(pageSize + 1);
    const rows = page.slice(0, pageSize);
    const last = rows.at(-1);
    const open =
        review && last
            ? await db
                  .select({ postId: reports.postId, reason: reports.reason, postRevision: reports.postRevision, count: sql<number>`count(*)::int` })
                  .from(reports)
                  .where(
                      and(
                          openReport,
                          inArray(
                              reports.postId,
                              rows.map((p) => p.id),
                          ),
                      ),
                  )
                  .groupBy(reports.postId, reports.reason, reports.postRevision)
            : [];
    return c.json({
        success: true,
        data: {
            posts: rows.map((row) => ({
                ...present(row, actor(c)),
                authorId: review ? row.authorUserId : null,
                reports: open.filter((r) => r.postId === row.id).map(({ reason, postRevision, count }) => ({ reason, postRevision, count })),
            })),
            cursor: page.length > pageSize && last ? `${last.createdAt.getTime()}:${last.id}${popular ? ":" + last.likeCount : ""}` : null,
            newer: null,
        },
    });
}
app.get("/posts", verified, endpoint("getCommunityPosts", "Browse shared armies and bases", feed), validator("query", query), (c) =>
    list(c, c.req.valid("query")),
);
app.get(
    "/posts/newer",
    verified,
    endpoint("getNewerCommunityPosts", "Read the posts above a cursor", feed),
    validator("query", z.object({ kind: z.enum(kinds), cursor: z.string().regex(/^\d{13}:[1-9]\d{0,8}$/) })),
    async (c) => {
        const { kind, cursor } = c.req.valid("query");
        const [time, id] = cursor.split(":").map(Number);
        const { rows, more } = await above(c, kind, { createdAt: new Date(time!), id: id! });
        return c.json({ success: true, data: { posts: rows.map((row) => listed(row, c)), cursor: null, newer: more } });
    },
);
app.get(
    "/posts/:id/around",
    verified,
    endpoint("getCommunityPostsAround", "Read a post with the posts above and below it", feed),
    path,
    async (c) => {
        const [post] = await selectPosts(actor(c)).where(and(eq(posts.id, c.req.valid("param").id), published));
        if (!post) fail("Post unavailable.", 404);
        if (post.pinnedAt) return list(c, { kind: post.kind });
        const [top, bottom] = await Promise.all([above(c, post.kind, post), beside(c, post.kind, post, "older")]);
        const rows = [...top.rows, post, ...bottom.rows];
        return c.json({ success: true, data: { posts: rows.map((row) => listed(row, c)), cursor: bottom.more, newer: top.more } });
    },
);
app.get(
    "/review",
    reviewer,
    endpoint("getCommunityReview", "Review open reports and hidden posts", feed, true),
    validator("query", reviewQuery),
    (c) => list(c, c.req.valid("query"), true),
);
app.get(
    "/review/counts",
    reviewer,
    endpoint(
        "getCommunityReviewCounts",
        "Count reported and hidden posts and comments",
        z.object({ posts: reviewCounts, comments: reviewCounts }),
        true,
    ),
    async (c) => {
        const onPublishedPost = exists(
            db
                .select({ id: posts.id })
                .from(posts)
                .where(and(eq(posts.id, postComments.postId), published)),
        );
        const commentReported = exists(
            db
                .select({ id: commentReports.id })
                .from(commentReports)
                .where(and(eq(commentReports.commentId, postComments.id), isNull(commentReports.resolvedAt))),
        );
        const [reportedPosts, hiddenPosts, reportedComments, hiddenComments] = await Promise.all([
            db.$count(posts, reported),
            db.$count(posts, hidden),
            db.$count(postComments, and(onPublishedPost, commentReported)),
            db.$count(postComments, and(onPublishedPost, eq(postComments.visibility, "hidden"))),
        ]);
        return c.json({
            success: true,
            data: {
                posts: { reported: reportedPosts, hidden: hiddenPosts },
                comments: { reported: reportedComments, hidden: hiddenComments },
            },
        });
    },
);
app.get("/posts/:id", verified, endpoint("getCommunityPost", "Read a shared post", postSchema), path, async (c) => {
    const [post] = await selectPosts(actor(c)).where(and(eq(posts.id, c.req.valid("param").id), published));
    if (!post) fail("Post unavailable.", 404);
    return c.json({ success: true, data: { ...present(post, actor(c)), authorId: null, reports: [] } });
});

function parse(link: string) {
    const parsed = parseShareLink(link);
    if (!parsed) fail("Paste a Clash army, Home Village or War Base link.");
    return parsed;
}
app.post(
    "/preview",
    verified,
    endpoint("previewCommunityLink", "Preview a Clash link", previewSchema.extend({ duplicate: z.boolean() })),
    smallBody,
    validator("json", z.object({ link })),
    async (c) => {
        const parsed = parse(c.req.valid("json").link);
        const [match] = await db
            .select({ id: posts.id })
            .from(posts)
            .where(
                and(
                    eq(posts.authorUserId, actor(c)),
                    parsed.kind === "army" ? eq(posts.armyCode, parsed.armyCode) : eq(posts.layoutId, parsed.layoutId),
                ),
            )
            .limit(1);
        return c.json({ success: true, data: { ...previewSchema.parse(parsed), duplicate: !!match } });
    },
);

async function save(c: Context<AppEnv>, input: z.infer<typeof draft>, edit?: { id: number; revision: number }) {
    const parsed = parse(input.link);
    if (!validNotes(input.notesMarkdown)) fail("Use only bold, italics and simple lists in your notes. Shorten deeply nested lists.");
    const owner = and(eq(posts.authorUserId, actor(c)), published);
    const [current] = edit
        ? await db
              .select()
              .from(posts)
              .where(and(owner, eq(posts.id, edit.id)))
        : [];
    if (edit && !current) fail("Post unavailable.", 404);
    if (current && current.revision !== edit?.revision) fail("This post changed. Refresh and try again.", 409);
    if (current && current.kind !== parsed.kind) fail("The link must match the original post type.");
    if (parsed.kind === "base" && !current && !input.screenshot) fail("Add a screenshot of the base.");
    if (parsed.kind === "army" && input.screenshot !== undefined) fail("Only bases accept screenshots.");
    const images = input.screenshot ? await uploadScreenshot(input.screenshot) : null;
    const values = {
        kind: parsed.kind,
        title: input.title,
        notesMarkdown: input.notesMarkdown,
        townHall: parsed.kind === "base" ? parsed.townHall : (input.townHall ?? null),
        armyCode: parsed.armyCode,
        army: parsed.army ? armySchema.parse(parsed.army) : null,
        parserVersion: parsed.army ? parserVersion : null,
        dataVersion: parsed.army ? dataVersion : null,
        layoutId: parsed.layoutId,
        layoutType: parsed.layoutType,
        ...images,
    };
    const returning = { id: posts.id };
    try {
        const [saved] = edit
            ? await db
                  .update(posts)
                  .set({ ...values, revision: edit.revision + 1, updatedAt: new Date() })
                  .where(and(owner, eq(posts.id, edit.id), eq(posts.revision, edit.revision)))
                  .returning(returning)
            : await db
                  .insert(posts)
                  .values({ ...values, authorUserId: actor(c) })
                  .returning(returning);
        if (!saved) fail("This post changed. Refresh and try again.", 409);
        if (images && current) await discardImages(current);
        return c.json({ success: true, data: saved });
    } catch (error) {
        if (images) await discardImages(images);
        throw error;
    }
}
app.post("/posts", verified, endpoint("createCommunityPost", "Share an army or base", saved), limit, validator("json", draft), (c) =>
    save(c, c.req.valid("json")),
);
app.put(
    "/posts/:id",
    verified,
    endpoint("updateCommunityPost", "Edit your post", saved),
    limit,
    path,
    validator("json", draft.extend({ revision })),
    (c) => {
        const body = c.req.valid("json");
        return save(c, body, { id: c.req.valid("param").id, revision: body.revision });
    },
);
app.delete(
    "/posts/:id",
    verified,
    endpoint("deleteCommunityPost", "Remove your post", saved),
    path,
    validator("query", z.object({ revision: id })),
    async (c) => {
        const { id } = c.req.valid("param");
        const [deleted] = await db
            .delete(posts)
            .where(and(eq(posts.id, id), eq(posts.authorUserId, actor(c)), eq(posts.revision, c.req.valid("query").revision)))
            .returning();
        if (!deleted) fail("Post unavailable or changed.", 404);
        await discardImages(deleted);
        return c.json({ success: true, data: { id } });
    },
);

app.get(
    "/posts/:id/media/:size",
    verified,
    describeRoute({
        operationId: "getCommunityMedia",
        role: "Verified",
        tags: ["community"],
        description: "View a shared screenshot",
        responses: { 200: { description: "WebP image", content: { "image/webp": { schema: { type: "string", format: "binary" } } } } },
    }),
    validator("param", z.object({ id, size: z.enum(["thumbnail", "full"]) })),
    validator("query", z.object({ v: z.string().max(20).optional().describe("Post revision, lets the browser keep the image") })),
    async (c) => {
        const { id, size } = c.req.valid("param");
        const [post] = await db
            .select({ key: size === "thumbnail" ? posts.thumbnailKey : posts.imageKey, visibility: posts.visibility })
            .from(posts)
            .where(eq(posts.id, id));
        // API keys never see hidden images, whatever role their owner has.
        const allowed = post?.visibility === "published" || (!c.get("apiKey") && (await isReviewer(actor(c))).success);
        if (!post?.key || !allowed) fail("Image unavailable.", 404);
        return c.body(await readScreenshot(post.key), 200, {
            "Content-Type": "image/webp",
            "X-Content-Type-Options": "nosniff",
            // `v` changes with every edit, so this can't go stale.
            "Cache-Control": c.req.valid("query").v ? "private, max-age=86400" : "private, no-store",
        });
    },
);

app.get(
    "/gif",
    verified,
    describeRoute({
        operationId: "getCommunityGif",
        role: "Verified",
        tags: ["community"],
        description: "Load a GIF linked in a comment",
        responses: { 200: { description: "GIF or WebP image", content: { "image/gif": { schema: { type: "string", format: "binary" } } } } },
    }),
    validator("query", z.object({ url: z.string().max(1000) })),
    async (c) => {
        const source = gifSource(c.req.valid("query").url);
        if (!source) fail("Use an https link to a GIF.");
        const { type, body } = await fetchGif(source);
        return c.body(body, 200, {
            "Content-Type": type,
            "X-Content-Type-Options": "nosniff",
            "Cache-Control": "private, max-age=604800",
        });
    },
);

app.post(
    "/posts/:id/reports",
    verified,
    endpoint("reportCommunityPost", "Report a broken link or inappropriate post", saved),
    smallBody,
    path,
    validator("json", z.strictObject({ reason, revision })),
    async (c) => {
        const { id } = c.req.valid("param");
        const { reason, revision } = c.req.valid("json");
        await db.transaction(async (tx) => {
            const [post] = await tx
                .select({ kind: posts.kind })
                .from(posts)
                .where(and(eq(posts.id, id), published, eq(posts.revision, revision)))
                .for("share");
            if (!post) fail("Post unavailable or changed.", 404);
            if (post.kind === "army" && reason === "mismatched_image") fail("Army posts have no screenshots.");
            await tx
                .insert(reports)
                .values({ postId: id, reporterUserId: actor(c), postRevision: revision, reason })
                .onConflictDoNothing();
        });
        return c.json({ success: true, data: { id } });
    },
);
app.post(
    "/posts/:id/moderate",
    reviewer,
    endpoint("moderateCommunityPost", "Hide, restore or resolve open reports on a post", saved, true),
    smallBody,
    path,
    validator("json", moderation),
    async (c) => {
        const { id } = c.req.valid("param");
        const { action, revision } = c.req.valid("json");
        const visibility = action === "hide" ? "hidden" : "published";
        const wasPinned = await db.transaction(async (tx) => {
            const [post] = await tx
                .select({ visibility: posts.visibility, pinnedAt: posts.pinnedAt })
                .from(posts)
                .where(and(eq(posts.id, id), eq(posts.revision, revision)))
                .for("update");
            if (!post) fail("Post unavailable or changed.", 409);
            if (action !== "resolve") {
                if (post.visibility === visibility) fail("Visibility already changed.", 409);
                await tx
                    .update(posts)
                    .set({ visibility, pinnedAt: null, pinnedByUserId: null, revision: revision + 1, updatedAt: new Date() })
                    .where(eq(posts.id, id));
            }
            const resolved = await tx
                .update(reports)
                .set({ resolvedAt: new Date(), resolvedByUserId: actor(c) })
                .where(and(eq(reports.postId, id), openReport))
                .returning({ id: reports.id });
            if (!resolved.length && action === "resolve") fail("Reports already resolved.", 409);
            return action === "hide" && !!post.pinnedAt;
        });
        if (wasPinned) logAction(c, { action: "community.unpin", targetType: "community_post", targetId: id, metadata: { reason: "hidden" } });
        logAction(c, { action: `community.${action}`, targetType: "community_post", targetId: id, metadata: { revision } });
        return c.json({ success: true, data: { id } });
    },
);

app.put(
    "/posts/:id/like",
    verified,
    endpoint("setCommunityLike", "Set your like on a published post", z.object({ liked: z.boolean(), likeCount: z.number() })),
    smallBody,
    path,
    validator("json", z.strictObject({ liked: z.boolean() })),
    async (c) => {
        const { id } = c.req.valid("param");
        const { liked } = c.req.valid("json");
        const userId = actor(c);
        const likeCount = await withPublishedPost(id, async (tx) => {
            if (liked) await tx.insert(likes).values({ postId: id, userId }).onConflictDoNothing();
            else await tx.delete(likes).where(and(eq(likes.postId, id), eq(likes.userId, userId)));
            return tx.$count(likes, eq(likes.postId, id));
        });
        return c.json({ success: true, data: { liked, likeCount } });
    },
);

app.put(
    "/posts/:id/pin",
    reviewer,
    endpoint("setCommunityPin", "Pin or unpin a published post", saved, true),
    smallBody,
    path,
    validator("json", z.strictObject({ pinned: z.boolean(), revision, expectedPinnedAt: z.iso.datetime().nullable() })),
    async (c) => {
        const { id } = c.req.valid("param");
        const { pinned, revision, expectedPinnedAt } = c.req.valid("json");
        await db.transaction(async (tx) => {
            const [post] = await tx
                .select({ kind: posts.kind, pinnedAt: posts.pinnedAt })
                .from(posts)
                .where(and(eq(posts.id, id), published, eq(posts.revision, revision)))
                .for("update");
            if (!post || (post.pinnedAt?.toISOString() ?? null) !== expectedPinnedAt || !!post.pinnedAt === pinned)
                fail("Post or pin changed. Refresh and try again.", 409);
            if (pinned) {
                await tx.execute(sql`select pg_advisory_xact_lock(hashtext('community.pin'),hashtext(${post.kind}))`);
                const total = await tx.$count(posts, and(eq(posts.kind, post.kind), isNotNull(posts.pinnedAt)));
                if (total >= pinsPerKind) fail("All three pins are in use. Unpin another post in this category first.", 409);
            }
            await tx
                .update(posts)
                .set({ pinnedAt: pinned ? new Date() : null, pinnedByUserId: pinned ? actor(c) : null })
                .where(eq(posts.id, id));
        });
        logAction(c, { action: pinned ? "community.pin" : "community.unpin", targetType: "community_post", targetId: id, metadata: { revision } });
        return c.json({ success: true, data: { id } });
    },
);
app.get(
    "/storage",
    reviewer,
    endpoint(
        "getCommunityStorage",
        "Count stored base screenshots and bytes including thumbnails",
        z.object({ photos: z.number(), bytes: z.number() }),
        true,
    ),
    async (c) => {
        return c.json({ success: true, data: await screenshotUsage() });
    },
);
app.route("/", comments);
export default app;
