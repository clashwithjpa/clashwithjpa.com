import { isReviewer, isVerified } from "@/lib/auth/functions";
import { db } from "@/lib/db";
import { communityPost as posts } from "@/lib/db/schema";
import { hasAccessAuthMiddleware } from "@/lib/http/middlewares";
import { describeRoute } from "@/lib/http/openapi";
import { ErrorResponseSchema, rowId, SuccessResponseSchema, type AppEnv } from "@/lib/types";
import { and, eq } from "drizzle-orm";
import type { Context } from "hono";
import { resolver, validator } from "hono-openapi";
import { bodyLimit } from "hono/body-limit";
import { HTTPException } from "hono/http-exception";
import z from "zod/v4";

export const verified = hasAccessAuthMiddleware(isVerified);
export const reviewer = hasAccessAuthMiddleware(isReviewer);
export const id = rowId;
export const path = validator("param", z.object({ id }));
export const revision = z.number().int().positive().max(2147483647);
export const saved = z.object({ id: z.number() });
export const reviewStatus = z.enum(["reported", "hidden"]).optional();
export const reviewCounts = z.object({ reported: z.number(), hidden: z.number() });
export function endpoint(operationId: string, description: string, data: z.ZodType, review = false) {
    const error = { description: "Request failed", content: { "application/json": { schema: resolver(ErrorResponseSchema) } } };
    return describeRoute({
        operationId,
        description,
        tags: ["community"],
        role: review ? "Reviewer" : "Verified",
        responses: {
            200: { description: "Success", content: { "application/json": { schema: resolver(SuccessResponseSchema(data)) } } },
            400: error,
            401: error,
            403: error,
            404: error,
            409: error,
            413: error,
            429: error,
        },
    });
}
export function fail(message: string, status: 400 | 404 | 409 = 400): never {
    throw new HTTPException(status, { message });
}
export const smallBody = bodyLimit({ maxSize: 16384 });
export const actor = (c: Context<AppEnv>) => c.get("user")!.id;
export const published = eq(posts.visibility, "published");
export const moderation = z.strictObject({ action: z.enum(["hide", "restore", "resolve"]), revision });

export type Transaction = Parameters<Parameters<typeof db.transaction>[0]>[0];
export function withPublishedPost<T>(postId: number, write: (tx: Transaction) => Promise<T>) {
    return db.transaction(async (tx) => {
        const [post] = await tx
            .select({ id: posts.id })
            .from(posts)
            .where(and(eq(posts.id, postId), published))
            .for("share");
        if (!post) fail("Post unavailable.", 404);
        return write(tx);
    });
}
