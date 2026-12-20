import { config } from "@/lib/config";
import type { Env } from "hono";
import type { Store } from "hono-rate-limiter";
import RedisClient from "ioredis";
import { RedisStore, type RedisReply } from "rate-limit-redis";

const client = new RedisClient(config.JPA_REDIS_URL);

export function rateLimitStore<E extends Env = Env>(prefix?: string) {
    return new RedisStore({
        prefix,
        sendCommand: (command: string, ...args: string[]) => client.call(command, ...args) as Promise<RedisReply>,
    }) as unknown as Store<E>;
}
