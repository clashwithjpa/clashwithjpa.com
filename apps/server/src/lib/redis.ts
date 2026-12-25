import { config } from "@/lib/config";
import * as Sentry from "@sentry/node";
import { Redis } from "ioredis";

export const redis = new Redis(config.JPA_REDIS_URL, { maxRetriesPerRequest: 2, commandTimeout: 2000 });

let reported = false;
redis.on("error", (error) => {
    console.error("Redis:", error.message);
    if (!reported) Sentry.captureException(error);
    reported = true;
});
redis.on("ready", () => (reported = false));
