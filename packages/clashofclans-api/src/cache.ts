import type Redis from "ioredis";

export class RedisCache {
    private redis: Redis;
    private prefix: string;

    constructor(redis: Redis, prefix = "coc") {
        this.redis = redis;
        this.prefix = prefix;
    }

    private buildKey(path: string, query?: Record<string, string>): string {
        let key = `${this.prefix}:${path}`;
        if (query && Object.keys(query).length > 0) {
            const sorted = Object.entries(query).sort(([a], [b]) => a.localeCompare(b));
            const qs = sorted.map(([k, v]) => `${k}=${v}`).join("&");
            key += `?${qs}`;
        }
        return key;
    }

    async get<T>(path: string, query?: Record<string, string>): Promise<T | null> {
        const key = this.buildKey(path, query);
        try {
            const raw = await this.redis.get(key);
            if (raw === null) return null;
            return JSON.parse(raw) as T;
        } catch {
            return null;
        }
    }

    async set(path: string, data: unknown, ttlSeconds: number, query?: Record<string, string>): Promise<void> {
        const key = this.buildKey(path, query);
        await this.redis.set(key, JSON.stringify(data), "EX", ttlSeconds).catch(() => {});
    }

    async del(path: string, query?: Record<string, string>): Promise<void> {
        const key = this.buildKey(path, query);
        await this.redis.del(key);
    }

    async flush(): Promise<void> {
        const keys = await this.redis.keys(`${this.prefix}:*`);
        if (keys.length > 0) {
            await this.redis.del(...keys);
        }
    }
}
