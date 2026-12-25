import assert from "node:assert/strict";
import { createServer, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { after, afterEach, before, beforeEach, test } from "node:test";
import { ClashAPIError, ClashOfClansAPI, LANES, RequestScheduler, type ClashOfClansAPIConfig } from "@repo/clashofclans-api";

type Handler = (res: ServerResponse, tag: string, nth: number) => void;

const send = (res: ServerResponse, status: number, body: unknown, headers: Record<string, string> = {}) =>
    res.writeHead(status, { "content-type": "application/json", ...headers }).end(JSON.stringify(body));
const player: Handler = (res, tag) => send(res, 200, { tag, name: tag }, { "cache-control": "max-age=60" });

let handler: Handler = player;
let asked: { tag: string; at: number }[] = [];
const game = createServer((req, res) => {
    const tag = decodeURIComponent(req.url!.split("/")[3]!);
    asked.push({ tag, at: Date.now() });
    const nth = asked.filter((a) => a.tag === tag).length;
    setTimeout(() => handler(res, tag, nth), 20);
});

let cache = new Map<string, { value: string; ttl: number }>();
const redis = {
    get: async (key: string) => cache.get(key)?.value ?? null,
    set: async (key: string, value: string, _: string, ttl: number) => void cache.set(key, { value, ttl }),
};

let clients: ClashOfClansAPI[] = [];
function client(config: Partial<ClashOfClansAPIConfig> = {}) {
    const baseUrl = `http://127.0.0.1:${(game.address() as AddressInfo).port}`;
    const api = new ClashOfClansAPI({ baseUrl, apiToken: "test", redis: redis as never, ...config });
    clients.push(api);
    return api;
}
const tags = (prefix: string, count: number) => Array.from({ length: count }, (_, i) => `#${prefix}${i}`);

before(() => new Promise<void>((resolve) => game.listen(0, "127.0.0.1", resolve)));
beforeEach(() => {
    handler = player;
    asked = [];
    cache = new Map();
});
afterEach(async () => {
    for (const api of clients) await api.destroy();
    clients = [];
    await new Promise((resolve) => setTimeout(resolve, 50));
});
after(() => {
    game.close();
    game.closeAllConnections();
});

test("a page opens at once while a sync has hundreds of requests waiting", async () => {
    const api = client({ rateLimit: { perSecond: 30, syncPerSecond: 10 } });
    for (const tag of tags("S", 300)) void api.at("sync").getPlayer(tag);
    await new Promise((resolve) => setTimeout(resolve, 1500));
    assert.ok(asked.length <= 18, `the sync sent ${asked.length} in 1.5 s`);

    const start = Date.now();
    await Promise.all(tags("P", 15).map((tag) => api.at("staff").getPlayer(tag)));
    assert.ok(Date.now() - start < 400, `15 staff requests took ${Date.now() - start} ms`);
});

test("lanes go in order once the limit is reached", async () => {
    const scheduler = new RequestScheduler({ perSecond: 20, syncPerSecond: 20 });
    for (let i = 0; i < 20; i++) scheduler.enqueue("staff");
    const order: string[] = [];
    const lanes = LANES.toReversed().flatMap((lane) => [lane, lane]);
    await Promise.all(lanes.map((lane) => scheduler.enqueue(lane).ready.then(() => order.push(lane))));
    assert.deepEqual(order, lanes.toReversed());
    scheduler.destroy();
});

test("a waiting sync request moves up when staff want the same player", async () => {
    const api = client({ rateLimit: { perSecond: 30, syncPerSecond: 2 } });
    for (const tag of tags("S", 40)) void api.at("sync").getPlayer(tag);
    const start = Date.now();
    const found = await api.at("staff").getPlayer("#S39");
    assert.equal(found.tag, "#S39");
    assert.ok(Date.now() - start < 300);
    assert.equal(asked.filter((a) => a.tag === "#S39").length, 1);
});

test("a 429 waits as long as the game asks and then goes through", async () => {
    handler = (res, tag, nth) => (nth === 1 ? send(res, 429, { reason: "requestThrottled" }, { "retry-after": "1" }) : player(res, tag, nth));
    const start = Date.now();
    await client().at("staff").getPlayer("#A");
    assert.ok(Date.now() - start >= 1000);
    assert.equal(asked.length, 2);
});

test("maintenance stops the sync, while a person gets the error right away", async () => {
    handler = (res) => send(res, 503, { reason: "inMaintenance" });
    const api = client();
    const down = (error: unknown) => error instanceof ClashAPIError && error.status === 503;
    await assert.rejects(api.at("staff").getPlayer("#A"), down);
    void api
        .at("sync")
        .getPlayer("#B")
        .catch(() => {});
    await new Promise((resolve) => setTimeout(resolve, 300));
    await assert.rejects(api.at("member").getPlayer("#C"), down);
    assert.deepEqual(
        asked.map((a) => a.tag),
        ["#A", "#C"],
    );
});

test("a refused token isn't mistaken for a private war log, and nothing remembers it", async () => {
    let refused = true;
    handler = (res, tag, nth) => (refused ? send(res, 403, { reason: "accessDenied" }, { "cache-control": "max-age=60" }) : player(res, tag, nth));
    const api = client();
    const is = (tokenRefused: boolean) => (error: unknown) => error instanceof ClashAPIError && error.tokenRefused === tokenRefused;
    await assert.rejects(api.getPlayer("#A"), is(true));
    await assert.rejects(api.getClanWarLog("#B"), is(false));
    await assert.rejects(api.getCurrentWar("#C"), is(false));
    refused = false;
    assert.equal((await api.getPlayer("#A")).tag, "#A");
    await assert.rejects(api.getClanWarLog("#B"), is(false));
});

test("nobody at a page waits longer than 10 seconds, and the answer is ready for the next try", async () => {
    handler = (res, tag, nth) => (nth === 1 ? send(res, 429, {}, { "retry-after": "12" }) : player(res, tag, nth));
    const api = client();
    const start = Date.now();
    await assert.rejects(api.at("staff").getPlayer("#A"), ClashAPIError);
    assert.ok(Date.now() - start < 10_500);
    await new Promise((resolve) => setTimeout(resolve, 2700));
    assert.equal((await api.at("staff").getPlayer("#A")).tag, "#A");
    assert.equal(asked.length, 2);
});

test("a token check is never sent twice after a failure", async () => {
    handler = (res) => send(res, 500, {});
    await assert.rejects(client().verifyPlayerToken("#A", "token"));
    assert.equal(asked.length, 1);
});

test("answers are kept for as long as the game says, and unknown tags aren't asked for again", async () => {
    handler = (res, tag, nth) => (tag === "#N0PE" ? send(res, 404, { reason: "notFound" }) : player(res, tag, nth));
    const fresh: string[] = [];
    const api = client({ onPlayer: (p) => fresh.push(p.tag) });
    await api.getPlayer("#A");
    await api.getPlayer("#A");
    assert.equal(cache.get("coc:/v1/players/%23A")?.ttl, 60);
    assert.deepEqual(fresh, ["#A"]);
    for (let i = 0; i < 2; i++)
        await assert.rejects(api.getPlayer("#NOPE"), (error: unknown) => error instanceof ClashAPIError && error.status === 404);
    assert.deepEqual(
        asked.map((a) => a.tag),
        ["#A", "#N0PE"],
    );
});
