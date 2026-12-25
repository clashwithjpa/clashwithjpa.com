import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { test } from "node:test";
import { Hono } from "hono";

const mocks: Record<string, string> = {
    config: 'export const config={NODE_ENV:"production",JPA_APP_URL:"https://site.test"}',
    // Set REDIS_TEST_URL to a throwaway Redis to run this against the real store.
    redis: process.env.REDIS_TEST_URL
        ? 'import {Redis} from "ioredis"; export const redis=new Redis(process.env.REDIS_TEST_URL)'
        : 'export const redis={call:async()=>{throw new Error("offline")}}',
};
registerHooks({
    load(url, ctx, next) {
        for (const [key, source] of Object.entries(mocks)) {
            if (url.endsWith(`/lib/${key}.ts`)) return { source, format: "module", shortCircuit: true };
        }
        return next(url, ctx);
    },
});

test("Rate limits", async (t) => {
    const limits = await import("../src/lib/rate-limit");
    const { redis } = (await import("../src/lib/redis")) as unknown as { redis: { quit?: () => Promise<unknown>; ping?: () => Promise<unknown> } };
    await redis.ping?.();
    t.after(() => redis.quit?.());

    const app = new Hono<{ Variables: Record<string, unknown> }>();
    app.use("*", limits.networkLimit as never);
    app.use("*", async (c, next) => {
        const user = c.req.header("user");
        const key = c.req.header("key");
        c.set("user", user ? { id: user } : null);
        c.set("apiKey", key ? { id: key, hourlyLimit: 150 } : null);
        await next();
    });
    app.use("*", limits.apiKeyBurstLimit as never, limits.apiKeyHourlyLimit as never, limits.requestLimit as never);
    app.all("*", (c) => c.text("ok"));

    const send = async (n: number, ip: string, path = "/coc/clan/1", method = "GET", headers: Record<string, string> = {}) => {
        let ok = 0;
        let last!: Response;
        for (let i = 0; i < n; i++) {
            last = await app.request(path, { method, headers: { "cf-connecting-ip": ip, ...headers } });
            if (last.status === 200) ok++;
        }
        return { ok, last };
    };

    await t.test("a guest can refresh the wars page over and over", async () => {
        assert.equal((await send(23 * 10, "1.0.0.1")).ok, 230);
    });

    await t.test("a guest flooding reads is stopped, and told when to come back", async () => {
        const { ok, last } = await send(310, "1.0.0.2");
        assert.equal(ok, 300);
        assert.equal(last.status, 429);
        assert.match(((await last.json()) as { error: string }).error, /^Too many requests\. Try again in \d+ seconds?\.$/);
        assert.ok(Number(last.headers.get("retry-after")) > 0);
    });

    await t.test("signed-in people on one network don't use up each other's limit", async () => {
        assert.equal((await send(550, "1.0.0.3", "/admin/users", "GET", { user: "a" })).ok, 550);
        assert.equal((await send(550, "1.0.0.3", "/admin/users", "GET", { user: "b" })).ok, 550);
    });

    await t.test("changes and heavy work have their own smaller limits", async () => {
        const as = { user: "c" };
        assert.equal((await send(130, "1.0.0.4", "/admin/coc-accounts/1/weight", "PUT", as)).ok, 120);
        assert.equal((await send(25, "1.0.0.4", "/admin/coc-accounts/sync", "POST", as)).ok, 20);
        assert.equal((await send(1, "1.0.0.4", "/user", "GET", as)).ok, 1);
    });

    await t.test("one network can't flood, whoever it claims to be", async () => {
        let ok = 0;
        for (let i = 0; i < 1210; i++) ok += (await send(1, "1.0.0.5", "/user", "GET", { user: `fake${i}` })).ok;
        assert.equal(ok, 1200);
    });

    await t.test("switching IPv6 address doesn't give a new limit", async () => {
        assert.equal(limits.networkOf("2001:db8:0:1::5"), limits.networkOf("2001:0db8:0000:0001:aaaa:bbbb:cccc:dddd"));
        assert.notEqual(limits.networkOf("2001:db8:0:1::5"), limits.networkOf("2001:db8:0:2::5"));
        assert.equal(limits.networkOf("::ffff:1.2.3.4"), "1.2.3.4");
        assert.equal(limits.networkOf("::1"), "0:0:0:0::/64");
    });

    await t.test("a key gets its minute and hourly quota, and its usage can be read back", async () => {
        const { ok } = await send(130, "1.0.0.6", "/coc/clan/1", "GET", { key: "k", user: "d" });
        assert.equal(ok, 120);
        const hour = await limits.apiKeyHour("k");
        assert.equal(hour.used, 120);
        assert.ok(hour.resetAt!.getTime() > Date.now());
        assert.deepEqual(await limits.apiKeyHour("unused"), { used: 0, resetAt: null });
    });

    await t.test("a key in steady use gets its hour back", { skip: !!process.env.REDIS_TEST_URL }, async (t) => {
        t.mock.timers.enable({ apis: ["Date"], now: Date.now() });
        const steady = { key: "steady", user: "e" };
        let blocked = 0;
        for (let minute = 0; minute < 180; minute++) {
            t.mock.timers.tick(60_000);
            blocked += 2 - (await send(2, "1.0.0.7", "/coc/clan/1", "GET", steady)).ok;
        }
        assert.equal(blocked, 0);
    });
});
