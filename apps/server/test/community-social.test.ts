import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { test } from "node:test";
import { GetObjectCommand, ListObjectsV2Command, S3Client } from "@aws-sdk/client-s3";
import { Hono } from "hono";
import { Pool } from "pg";
import "dotenv/config";

test("Community API with an isolated PostgreSQL schema", async (t) => {
    assert.ok(process.env.JPA_DATABASE_URL, "Set JPA_DATABASE_URL to a development database.");
    const schema = "community_test_" + crypto.randomUUID().replaceAll("-", "");
    const pool = new Pool({ connectionString: process.env.JPA_DATABASE_URL, options: `-c search_path=${schema}` });
    await pool.query(`create schema ${schema}`);
    t.after(async () => {
        await pool.query(`drop schema ${schema} cascade`);
        await pool.end();
    });
    await pool.query(`create table "user"(id text primary key, name text not null, image text, role text);
        insert into "user"(id, name) values ('a','Author'),('b','Member'),('r','Reviewer'),('s','Spammer')`);
    for (const name of ["0037_community", "0038_community_social"]) {
        const migration = readFileSync(`drizzle/${name}.sql`, "utf8");
        await pool.query(migration.replaceAll('"public".', `"${schema}".`));
    }

    assert.equal((await pool.query("select current_schema()")).rows[0].current_schema, schema);
    const events: string[] = [];
    Object.assign(globalThis, { pool, events });
    const mocks = {
        "db/index": 'import {drizzle} from "drizzle-orm/node-postgres"; export const db=drizzle(globalThis.pool)',
        "db/functions": "export function getApiKeyOwner(){}",
        "auth/index": 'export const auth={api:{userHasPermission:async({body})=>({success:body.userId==="r"||body.permissions.jpa[0]==="cwl"})}}',
        audit: "export function logAction(c,event){ globalThis.events.push(event.action) }",
        config: 'export const config={JPA_APP_URL:"https://example.test/",S3_ENDPOINT:"http://localhost:1",RUSTFS_ACCESS_KEY:"test",RUSTFS_SECRET_KEY:"test"}',
        "rate-limit":
            'import {MemoryStore} from "hono-rate-limiter";export const API_KEY_HOURLY_LIMIT=600;export const rateLimitStore=()=>new MemoryStore()',
    };
    let listings = 0;
    const photoId = crypto.randomUUID();
    t.mock.method(S3Client.prototype, "send", async (command: ListObjectsV2Command | GetObjectCommand) => {
        if (command instanceof GetObjectCommand) return { Body: { transformToWebStream: () => new Response("image").body } };
        assert.ok(command instanceof ListObjectsV2Command);
        assert.equal(command.input.Bucket, "community");
        listings++;
        if (command.input.ContinuationToken === "page2")
            return {
                Contents: [
                    { Key: photoId + "/thumbnail.webp", Size: 20 },
                    { Key: crypto.randomUUID() + "/full.webp", Size: 300 },
                ],
            };
        return {
            Contents: [
                { Key: photoId + "/full.webp", Size: 100 },
                { Key: "unrelated", Size: 99 },
            ],
            NextContinuationToken: "page2",
        };
    });
    const hooks = registerHooks({
        load(url, ctx, next) {
            for (const [key, source] of Object.entries(mocks)) {
                if (url.endsWith(`/lib/${key}.ts`)) return { source, format: "module", shortCircuit: true };
            }
            return next(url, ctx);
        },
    });
    t.after(() => hooks.deregister());
    type Variables = {
        user: { id: string };
        session: { userId: string };
        apiKey: { permissions: { jpa: string[] } };
    };
    const app = new Hono<{ Variables: Variables }>();
    app.use("*", async (c, next) => {
        const id = c.req.header("owner")!;
        const scope = c.req.header("scope");
        c.set("user", { id });
        if (scope) c.set("apiKey", { permissions: { jpa: [scope] } });
        else c.set("session", { userId: id });
        await next();
    });
    app.route("/", (await import("../src/routes/community")).default);
    const { db } = await import("../src/lib/db");
    assert.equal(db.$client, pool);
    async function request(path: string, method = "GET", body?: unknown, owner = "a", status = 200, scope = "") {
        const res = await app.request(path, { method, headers: { "Content-Type": "application/json", owner, scope }, body: JSON.stringify(body) });
        const raw = await res.text();
        assert.equal(res.status, status, `${method} ${path} ${raw.slice(0, 200)}`);
        return JSON.parse(raw).data;
    }
    await request("/storage", "GET", undefined, "a", 401, "review");
    await request("/storage", "GET", undefined, "r", 403, "cwl");
    assert.equal(listings, 0);
    const totals = await Promise.all([request("/storage", "GET", undefined, "r"), request("/storage", "GET", undefined, "r", 200, "review")]);
    for (const result of totals) assert.deepEqual(result, { photos: 2, bytes: 420 });
    assert.equal(listings, 2);
    const draft = { title: "Dragons", townHall: 17, link: "https://link.clashofclans.com/en?action=CopyArmy&army=u2x8" };
    for (let i = 0; i < 17; i++) await request("/posts", "POST", { ...draft, townHall: i === 0 ? 16 : 17 });
    const ids = (page: { posts: { id: number }[] }) => page.posts.map((p) => p.id);
    const down = (from: number, to: number) => Array.from({ length: from - to + 1 }, (_, i) => from - i);
    const middle = await request("/posts/3/around");
    assert.deepEqual(ids(middle), down(15, 1));
    assert.equal(middle.cursor, null);
    const top = await request("/posts/newer?kind=army&cursor=" + encodeURIComponent(middle.newer));
    assert.deepEqual([ids(top), top.newer], [[17, 16], null]);
    const newest = await request("/posts/16/around");
    assert.deepEqual([ids(newest), newest.newer], [down(17, 4), null]);
    assert.deepEqual(ids(await request("/posts?kind=army&cursor=" + encodeURIComponent(newest.cursor))), [3, 2, 1]);
    await request("/posts/9999/around", "GET", undefined, "a", 404);
    await pool.query("update community_post set pinned_at=now() where id=2");
    assert.deepEqual(ids(await request("/posts/2/around")), [2, ...down(17, 7)]);
    assert.deepEqual(ids(await request("/posts/16/around")).slice(0, 3), [2, 17, 16]);
    await pool.query("update community_post set pinned_at=null where id=2");

    const { buildPostCard } = await import("../src/lib/card/community");
    const card = await buildPostCard(1);
    assert.equal(card?.url, "https://example.test/dashboard/community?post=1");
    assert.match(JSON.stringify(card.component), /TOWN HALL 16 ARMY.*2×.*View post.*Open in Clash/);
    assert.equal(await buildPostCard(9999), null);
    await pool.query("update community_post set title=$1 where id=2", ["<".repeat(100)]);
    const widest = JSON.stringify({ component: (await buildPostCard(2))!.component }).replace(/</g, "\\u003c");
    assert.ok(Buffer.byteLength(widest) < 3000);
    await pool.query("update community_post set title='Dragons' where id=2");

    const like = "/posts/1/like";
    await Promise.all([request(like, "PUT", { liked: true }), request(like, "PUT", { liked: true }, "a", 200, "cwl")]);
    assert.equal((await request("/posts/1")).likeCount, 1);
    assert.equal((await request("/posts/1")).liked, true);
    assert.equal((await request("/posts/1", "GET", undefined, "b")).liked, false);
    assert.equal((await request("/posts?sort=liked")).posts[0].id, 1);
    assert.deepEqual(await request(like, "PUT", { liked: false }), { liked: false, likeCount: 0 });

    const pin = { revision: 1, pinned: true, expectedPinnedAt: null };
    await request("/posts/1/pin", "PUT", pin, "a", 401, "review");
    await request("/posts/1/pin", "PUT", pin, "r", 403, "cwl");
    await request("/posts/1/pin", "PUT", pin, "r", 200, "review");
    const attempts = await Promise.all(
        [2, 3, 4].map((id) =>
            app.request(`/posts/${id}/pin`, {
                method: "PUT",
                headers: { "Content-Type": "application/json", owner: "r" },
                body: JSON.stringify(pin),
            }),
        ),
    );
    assert.deepEqual(attempts.map((res) => res.status).sort(), [200, 200, 409]);
    await pool.query(`insert into community_post(author_user_id,kind,title,town_hall,layout_id,layout_type,image_key,thumbnail_key)
        values ('b','base','War base',17,'TH17:WB:ABCdef123','WB','image','thumb')`);
    await request("/posts/18/pin", "PUT", pin, "r");
    const base = (await request("/posts?kind=base")).posts[0];
    assert.equal((await request("/posts?kind=base&layoutType=WB&search=wAr")).posts[0].id, 18);
    assert.equal((await request("/posts?kind=base&layoutType=HV")).posts.length, 0);
    assert.equal((await request("/posts?search=MEMBER")).posts[0].id, 18);
    assert.equal((await request("/posts?search=%25")).posts.length, 0);
    await request("/posts?search=%00", "GET", undefined, "a", 400);
    await request("/posts?layoutType=XX", "GET", undefined, "a", 400);
    assert.ok(base.pinnedAt);
    assert.equal((await request("/posts?mine=true&kind=base")).posts.length, 0);
    assert.equal((await pool.query("select pinned_by_user_id from community_post where id=18")).rows[0].pinned_by_user_id, "r");
    await request("/posts/18/pin", "PUT", { ...pin, pinned: false }, "r", 409);
    await request("/posts/18/pin", "PUT", { ...pin, pinned: false, expectedPinnedAt: base.pinnedAt }, "r");
    assert.equal((await request("/posts/18")).pinnedAt, null);
    await request("/posts/8/like", "PUT", { liked: true });
    for (const sort of ["newest", "liked"]) {
        const url = `/posts?kind=army&mine=true&townHall=17&search=drag&sort=${sort}`;
        const first = await request(url);
        assert.equal(first.posts.filter((p: { pinnedAt: string | null }) => p.pinnedAt).length, 2);
        assert.ok(first.posts[1].pinnedAt);
        if (sort === "liked") assert.equal(first.posts[2].id, 8);
        const second = await request(url + "&cursor=" + first.cursor);
        assert.deepEqual(
            [...first.posts, ...second.posts].map((p) => p.id).sort((a, b) => a - b),
            Array.from({ length: 16 }, (_, i) => i + 2),
        );
        assert.equal(second.cursor, null);
    }
    const thread = "/posts/1/comments";
    const content = "**Nice** attack";
    for (const value of [" ", "[bad](https://example.org)", "x".repeat(1001)]) await request(thread, "POST", { content: value }, "a", 400);
    const { id } = await request(thread, "POST", { content }, "b", 200, "cwl");
    const item = thread + "/" + id;
    await request(item, "PUT", { content, revision: 1 }, "a", 409);
    await request(item + "?revision=1", "DELETE", undefined, "a", 409);
    await request("/review/comments", "GET", undefined, "a", 401);
    await request(item + "/moderate", "POST", { revision: 1, action: "hide" }, "r", 403, "cwl");
    await request(item + "/moderate", "POST", { revision: 1, action: "hide" }, "a", 401, "review");
    await request("/posts/2/comments/" + id + "/reports", "POST", { revision: 1 }, "a", 409);
    for (let i = 0; i < 2; i++) await request(item + "/reports", "POST", { revision: 1 });
    await request(item, "PUT", { content: "Edited", revision: 1 }, "b");
    await request(item, "PUT", { content, revision: 1 }, "b", 409);
    const counts = () => request("/review/counts", "GET", undefined, "r");
    await request("/review/counts", "GET", undefined, "a", 401);
    const photo = async (owner: string, scope = "") => (await app.request("/posts/18/media/full", { headers: { owner, scope } })).status;
    assert.equal(await photo("a"), 200);
    await request("/posts/2/reports", "POST", { reason: "abuse", revision: 1 }, "b");
    await request("/posts/18/moderate", "POST", { action: "hide", revision: 1 }, "r");
    assert.deepEqual(await counts(), { posts: { reported: 1, hidden: 1 }, comments: { reported: 1, hidden: 0 } });
    assert.deepEqual([await photo("a"), await photo("r", "cwl"), await photo("r", "review"), await photo("r")], [404, 404, 404, 200]);
    const reviewed = async (query: string) =>
        (await request("/review" + query, "GET", undefined, "r")).posts.map((post: { id: number }) => post.id).sort((a: number, b: number) => a - b);
    assert.deepEqual([await reviewed("?status=reported"), await reviewed("?status=hidden"), await reviewed("")], [[2], [18], [2, 18]]);
    assert.equal((await request("/review?status=hidden", "GET", undefined, "r")).posts[0].authorId, "b");
    assert.equal((await request("/posts/2")).authorId, null);
    assert.ok((await request("/posts")).posts.every((post: { authorId: string | null }) => post.authorId === null));
    assert.equal((await request("/review/comments?status=reported", "GET", undefined, "r")).comments.length, 1);
    assert.equal((await request("/review/comments?status=hidden", "GET", undefined, "r")).comments.length, 0);
    await request("/posts/18/moderate", "POST", { action: "restore", revision: 2 }, "r");
    await request("/posts/2/moderate", "POST", { action: "resolve", revision: 1 }, "r");
    assert.deepEqual((await counts()).posts, { reported: 0, hidden: 0 });
    const review = async () => (await request("/review/comments", "GET", undefined, "r")).comments;
    assert.equal((await review())[0].reportCount, 1);
    assert.equal((await review())[0].changedSinceReport, true);
    assert.deepEqual([(await review())[0].authorId, (await request(thread)).comments[0].authorId], ["b", null]);
    assert.equal((await request(thread)).comments[0].reportCount, 0);
    const moderate = (action: string, revision: number) => request(item + "/moderate", "POST", { action, revision }, "r");
    await moderate("resolve", 2);
    assert.equal((await review()).length, 0);
    await moderate("hide", 2);
    assert.equal((await request("/posts/1")).commentCount, 0);
    assert.equal((await request(thread)).comments.length, 0);
    assert.equal((await review())[0].visibility, "hidden");
    await moderate("restore", 3);
    assert.equal((await request("/posts/1")).revision, 1);
    await request(item + "?revision=4", "DELETE", undefined, "b");
    for (let i = 0; i < 10; i++) await request(thread, "POST", { content }, "s");
    await request(thread, "POST", { content }, "s", 429, "cwl");
    await pool.query("insert into community_comment(post_id,author_user_id,content) select 1,'a','test' from generate_series(1,11)");
    const comments = await request(thread);
    assert.equal(comments.comments.length, 20);
    assert.equal((await request(thread + "?cursor=" + comments.cursor)).comments.length, 1);
    await request(like, "PUT", { liked: true });
    await request(thread + "/" + comments.comments[0].id + "/reports", "POST", { revision: 1 }, "b");
    await request("/posts/1/moderate", "POST", { action: "hide", revision: 1 }, "r");
    assert.equal(await buildPostCard(1), null);
    assert.equal((await review()).length, 0);
    await request(thread, "GET", undefined, "a", 404);
    await request(thread, "POST", { content }, "a", 404);
    await request(like, "PUT", { liked: true }, "a", 404);
    await request("/posts/1/moderate", "POST", { action: "restore", revision: 2 }, "r");
    assert.equal((await request("/posts/1")).pinnedAt, null);
    await request("/posts/1?revision=3", "DELETE");
    assert.equal((await pool.query("select * from community_comment")).rowCount, 0);
    assert.equal((await pool.query("select * from community_comment_report")).rowCount, 0);
    assert.equal((await pool.query("select * from community_like where post_id=1")).rowCount, 0);
    for (const action of ["pin", "unpin", "comment.resolve", "comment.hide", "comment.restore"]) assert.ok(events.includes("community." + action));
});
