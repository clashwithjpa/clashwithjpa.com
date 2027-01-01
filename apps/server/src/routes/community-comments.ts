import { logAction } from "@/lib/audit";
import {
    actor,
    endpoint,
    fail,
    id,
    moderation,
    path,
    published,
    reviewer,
    reviewStatus,
    revision,
    saved,
    smallBody,
    verified,
    withPublishedPost,
    type Transaction,
} from "@/lib/community/http";
import { validNotes } from "@/lib/community/links";
import { db } from "@/lib/db";
import { communityComment as comments, communityPost as posts, communityCommentReport as reports, user } from "@/lib/db/schema";
import { rateLimitStore } from "@/lib/http/rate-limit";
import type { AppEnv } from "@/lib/types";
import { and, desc, eq, exists, isNull, lt, or, sql } from "drizzle-orm";
import { Hono, type Context } from "hono";
import { validator } from "hono-openapi";
import { rateLimiter } from "hono-rate-limiter";
import z from "zod/v4";

const app = new Hono<AppEnv>();
const writeLimit = rateLimiter<AppEnv>({
    windowMs: 60_000,
    limit: 10,
    store: rateLimitStore<AppEnv>("community:comment:"),
    keyGenerator: actor,
    handler: (c) => c.json({ success: false, error: "Too many comment actions. Try again in a minute." }, 429),
});
const item = validator("param", z.object({ id, commentId: id }));
const paging = validator("query", z.object({ cursor: id.optional() }));
const reviewPaging = validator("query", z.object({ cursor: id.optional(), status: reviewStatus }));
const MAX_LINES = 40;
const draft = z.strictObject({
    content: z
        .string()
        .trim()
        .min(1)
        .max(1000)
        .refine((text) => text.split("\n").length <= MAX_LINES, `Keep it to ${MAX_LINES} lines`)
        .refine(validNotes),
});
const feed = z.object({
    comments: z.array(
        z.object({
            id: z.number(),
            postId: z.number(),
            postTitle: z.string(),
            author: z.string(),
            authorId: z.string().nullable().describe("Only sent to reviewers"),
            authorImage: z.string().nullable(),
            authorRole: z.string().nullable(),
            mine: z.boolean(),
            revision,
            visibility: z.enum(["published", "hidden"]),
            content: z.string(),
            createdAt: z.string(),
            updatedAt: z.string(),
            reportCount: z.number(),
            changedSinceReport: z.boolean(),
        }),
    ),
    cursor: z.number().nullable(),
});
const visible = eq(comments.visibility, "published");
const unresolved = isNull(reports.resolvedAt);
const openReports = and(eq(reports.commentId, comments.id), unresolved);
const pageSize = 20;

async function list(c: Context<AppEnv>, cursor?: number, postId?: number, status?: z.infer<typeof reviewStatus>) {
    const review = postId === undefined;
    const rows = await db
        .select({
            id: comments.id,
            postId: comments.postId,
            postTitle: posts.title,
            author: user.name,
            authorId: review ? user.id : sql<null>`null`,
            authorImage: user.image,
            authorRole: user.role,
            mine: sql<boolean>`${comments.authorUserId}=${actor(c)}`,
            revision: comments.revision,
            visibility: comments.visibility,
            content: comments.content,
            createdAt: comments.createdAt,
            updatedAt: comments.updatedAt,
            reportCount: review ? db.$count(reports, openReports) : sql<number>`0`,
            changedSinceReport: review
                ? exists(
                      db
                          .select({ id: reports.id })
                          .from(reports)
                          .where(and(openReports, lt(reports.commentRevision, comments.revision))),
                  )
                : sql<boolean>`false`,
        })
        .from(comments)
        .innerJoin(posts, eq(posts.id, comments.postId))
        .innerJoin(user, eq(user.id, comments.authorUserId))
        .where(
            and(
                published,
                cursor ? lt(comments.id, cursor) : undefined,
                review
                    ? or(
                          status === "reported" ? undefined : eq(comments.visibility, "hidden"),
                          status === "hidden" ? undefined : exists(db.select({ id: reports.id }).from(reports).where(openReports)),
                      )
                    : and(eq(comments.postId, postId), visible),
            ),
        )
        .orderBy(desc(comments.id))
        .limit(pageSize + 1);
    if (!review && !rows.length && !(await db.$count(posts, and(eq(posts.id, postId), published)))) fail("Post unavailable.", 404);
    return c.json({ success: true, data: { comments: rows.slice(0, pageSize), cursor: rows.length > pageSize ? rows[pageSize - 1]!.id : null } });
}
app.get("/posts/:id/comments", verified, endpoint("getCommunityComments", "Read published comments, newest first", feed), path, paging, (c) =>
    list(c, c.req.valid("query").cursor, c.req.valid("param").id),
);
app.get("/review/comments", reviewer, endpoint("getCommunityCommentReview", "Review reported and hidden comments", feed, true), reviewPaging, (c) =>
    list(c, c.req.valid("query").cursor, undefined, c.req.valid("query").status),
);

function writeComment(postId: number, write: (tx: Transaction) => Promise<number>) {
    return withPublishedPost(postId, async (tx) => {
        const id = await write(tx);
        const commentCount = await tx.$count(comments, and(eq(comments.postId, postId), visible));
        return { id, commentCount };
    });
}
const result = saved.extend({ commentCount: z.number() });
const target = (params: { id: number; commentId: number }, revision: number) =>
    and(eq(comments.id, params.commentId), eq(comments.postId, params.id), eq(comments.revision, revision));

app.post(
    "/posts/:id/comments",
    verified,
    endpoint("createCommunityComment", "Add a comment", result),
    smallBody,
    path,
    validator("json", draft),
    writeLimit,
    async (c) => {
        const { id } = c.req.valid("param");
        const { content } = c.req.valid("json");
        const data = await writeComment(id, async (tx) => {
            const [row] = await tx
                .insert(comments)
                .values({ postId: id, authorUserId: actor(c), content })
                .returning({ id: comments.id });
            return row!.id;
        });
        return c.json({ success: true, data });
    },
);
app.put(
    "/posts/:id/comments/:commentId",
    verified,
    endpoint("updateCommunityComment", "Edit your comment", result),
    smallBody,
    item,
    validator("json", draft.extend({ revision })),
    writeLimit,
    async (c) => {
        const params = c.req.valid("param");
        const { content, revision } = c.req.valid("json");
        const data = await writeComment(params.id, async (tx) => {
            const [row] = await tx
                .update(comments)
                .set({ content, revision: revision + 1, updatedAt: new Date() })
                .where(and(target(params, revision), visible, eq(comments.authorUserId, actor(c))))
                .returning({ id: comments.id });
            if (!row) fail("Comment unavailable or changed. Refresh and try again.", 409);
            return row.id;
        });
        return c.json({ success: true, data });
    },
);
app.delete(
    "/posts/:id/comments/:commentId",
    verified,
    endpoint("deleteCommunityComment", "Delete your comment", result),
    item,
    validator("query", z.object({ revision: id })),
    async (c) => {
        const params = c.req.valid("param");
        const data = await writeComment(params.id, async (tx) => {
            const [row] = await tx
                .delete(comments)
                .where(and(target(params, c.req.valid("query").revision), eq(comments.authorUserId, actor(c))))
                .returning({ id: comments.id });
            if (!row) fail("Comment unavailable or changed. Refresh and try again.", 409);
            return row.id;
        });
        return c.json({ success: true, data });
    },
);
app.post(
    "/posts/:id/comments/:commentId/reports",
    verified,
    endpoint("reportCommunityComment", "Report inappropriate content or spam", saved),
    smallBody,
    item,
    validator("json", z.strictObject({ revision })),
    writeLimit,
    async (c) => {
        const params = c.req.valid("param");
        const { revision } = c.req.valid("json");
        await withPublishedPost(params.id, async (tx) => {
            const [row] = await tx
                .select({ id: comments.id })
                .from(comments)
                .where(and(target(params, revision), visible))
                .for("share");
            if (!row) fail("Comment unavailable or changed.", 409);
            await tx
                .insert(reports)
                .values({ commentId: row.id, reporterUserId: actor(c), commentRevision: revision })
                .onConflictDoNothing();
        });
        return c.json({ success: true, data: { id: params.commentId } });
    },
);
app.post(
    "/posts/:id/comments/:commentId/moderate",
    reviewer,
    endpoint("moderateCommunityComment", "Hide, restore or resolve reports on a comment", result, true),
    smallBody,
    item,
    validator("json", moderation),
    async (c) => {
        const params = c.req.valid("param");
        const { action, revision } = c.req.valid("json");
        const data = await writeComment(params.id, async (tx) => {
            const [row] = await tx
                .select({ id: comments.id, visibility: comments.visibility })
                .from(comments)
                .where(target(params, revision))
                .for("update");
            if (!row) fail("Comment unavailable or changed.", 409);
            if (action !== "resolve") {
                const visibility = action === "hide" ? "hidden" : "published";
                if (row.visibility === visibility) fail("Visibility already changed.", 409);
                await tx
                    .update(comments)
                    .set({ visibility, revision: revision + 1, updatedAt: new Date() })
                    .where(eq(comments.id, row.id));
            }
            const resolved = await tx
                .update(reports)
                .set({ resolvedAt: new Date(), resolvedByUserId: actor(c) })
                .where(and(eq(reports.commentId, row.id), unresolved))
                .returning({ id: reports.id });
            if (!resolved.length && action === "resolve") fail("Reports already resolved.", 409);
            return row.id;
        });
        logAction(c, {
            action: `community.comment.${action}`,
            targetType: "community_comment",
            targetId: data.id,
            metadata: { postId: params.id, revision },
        });
        return c.json({ success: true, data });
    },
);
export default app;
