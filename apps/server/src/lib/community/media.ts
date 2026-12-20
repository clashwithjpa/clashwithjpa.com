import { config } from "@/lib/config";
import { db } from "@/lib/db";
import { communityPost } from "@/lib/db/schema";
import {
    CreateBucketCommand,
    DeleteObjectCommand,
    GetObjectCommand,
    HeadBucketCommand,
    ListObjectsV2Command,
    PutObjectCommand,
    S3Client,
} from "@aws-sdk/client-s3";
import * as Sentry from "@sentry/node";
import { inArray, or } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";
import sharp from "sharp";

const client = new S3Client({
    endpoint: config.S3_ENDPOINT,
    region: "ap-mumbai-1",
    forcePathStyle: true,
    credentials: { accessKeyId: config.RUSTFS_ACCESS_KEY, secretAccessKey: config.RUSTFS_SECRET_KEY },
});
const Bucket = "community";
type Images = Pick<typeof communityPost.$inferSelect, "imageKey" | "thumbnailKey">;
async function ensureBucket() {
    try {
        await client.send(new HeadBucketCommand({ Bucket }));
    } catch (error) {
        if ((error as { $metadata?: { httpStatusCode: number } }).$metadata?.httpStatusCode !== 404) throw error;
        try {
            await client.send(new CreateBucketCommand({ Bucket }));
        } catch (err) {
            if (!(err instanceof Error && err.name === "BucketAlreadyOwnedByYou")) throw err;
        }
    }
}

export async function encodeScreenshot(input: Buffer) {
    try {
        if (input.length > 5 * 1024 * 1024) throw new Error();
        const image = sharp(input, { limitInputPixels: 25_000_000, failOn: "warning" });
        const { format, pages } = await image.metadata();
        if (!["jpeg", "png", "webp"].includes(format) || (pages ?? 1) > 1) throw new Error();
        const render = (width: number) =>
            image.clone().rotate().resize({ width, height: width, fit: "inside", withoutEnlargement: true }).webp({ quality: 88 }).toBuffer();
        return await Promise.all([render(3072), render(800)]);
    } catch {
        throw new HTTPException(400, { message: "Choose a still PNG, JPEG or WebP under 5 MB and 25 megapixels." });
    }
}
async function remove(key: string) {
    await client.send(new DeleteObjectCommand({ Bucket, Key: key })).catch((error) => Sentry.captureException(error));
}
export async function discardImages({ imageKey, thumbnailKey }: Images) {
    if (imageKey) await remove(imageKey);
    if (thumbnailKey) await remove(thumbnailKey);
}
export async function uploadScreenshot(encoded: string) {
    const [full, thumb] = await encodeScreenshot(Buffer.from(encoded, "base64"));
    await ensureBucket();
    const prefix = crypto.randomUUID();
    const keys = { imageKey: prefix + "/full.webp", thumbnailKey: prefix + "/thumbnail.webp" };
    const put = (Key: string, Body: Buffer) => client.send(new PutObjectCommand({ Bucket, Key, Body, ContentType: "image/webp" }));
    try {
        await put(keys.imageKey, full);
        await put(keys.thumbnailKey, thumb);
        return keys;
    } catch (error) {
        await discardImages(keys);
        throw error;
    }
}
export async function readScreenshot(Key: string) {
    const result = await client.send(new GetObjectCommand({ Bucket, Key }));
    return result.Body!.transformToWebStream();
}

async function* screenshotPages() {
    let cursor: string | undefined;
    do {
        const page = await client.send(new ListObjectsV2Command({ Bucket, ContinuationToken: cursor })).catch((error) => {
            if (error.name === "NoSuchBucket") return null;
            throw error;
        });
        if (!page) return;
        cursor = page.NextContinuationToken;
        yield (page.Contents ?? []).filter((o) => o.Key && /^[\da-f-]{36}\/(full|thumbnail)\.webp$/.test(o.Key));
    } while (cursor);
}

async function measureStorage() {
    let photos = 0;
    let bytes = 0;
    for await (const page of screenshotPages()) {
        for (const object of page) {
            if (object.Key?.endsWith("/full.webp")) photos++;
            bytes += object.Size ?? 0;
        }
    }
    return { photos, bytes };
}

let usage: ReturnType<typeof measureStorage> | undefined;
export function screenshotUsage() {
    if (!usage) {
        usage = measureStorage()
            .then((result) => {
                setTimeout(() => {
                    usage = undefined;
                }, 60_000).unref();
                return result;
            })
            .catch((error) => {
                usage = undefined;
                throw error;
            });
    }
    return usage;
}

// Account deletions cascade in Postgres. The grace period protects uploads still being published.
export async function pruneScreenshots() {
    for await (const page of screenshotPages()) {
        const keys = page.flatMap((o) => (o.Key && o.LastModified && o.LastModified.getTime() < Date.now() - 86400000 ? [o.Key] : []));
        if (!keys.length) continue;
        const { imageKey, thumbnailKey } = communityPost;
        const rows = await db
            .select({ imageKey, thumbnailKey })
            .from(communityPost)
            .where(or(inArray(imageKey, keys), inArray(thumbnailKey, keys)));
        const live = new Set(rows.flatMap((row) => [row.imageKey, row.thumbnailKey]));
        for (const key of keys) if (!live.has(key)) await remove(key);
    }
}
