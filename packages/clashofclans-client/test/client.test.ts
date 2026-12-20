import assert from "node:assert/strict";
import { test } from "node:test";
import { getWarLogWarsPathTagSchema } from "../src/gen/zod.ts";
import { client, getCocClan, getRules, getWarLogWars, isResponseError, setPrivacy } from "../src/index.ts";

const api = client.createClient({ baseURL: "https://api.example.test", credentials: "include" });

test("clan tags, query parameters and session credentials reach fetch", async (t) => {
    t.mock.method(globalThis, "fetch", async (request: Request) => {
        assert.equal(request.url, "https://api.example.test/coc/war-log/%23ABC/wars?limit=10");
        assert.equal(request.credentials, "include");
        return Response.json({ success: true, data: { wars: [] } });
    });
    const result = await getWarLogWars({ client: api, path: { tag: "#ABC" }, query: { limit: 10 } });
    assert.deepEqual(result.data?.data.wars, []);
    assert.equal(getWarLogWarsPathTagSchema.safeParse("#ABC").success, true);
    assert.equal(getWarLogWarsPathTagSchema.safeParse("ABC").success, false);
});

test("mutations send JSON and preserve the API envelope", async (t) => {
    const body = { privacy: "Example" };
    t.mock.method(globalThis, "fetch", async (request: Request) => {
        assert.equal(request.method, "PUT");
        assert.equal(request.headers.get("content-type"), "application/json");
        assert.deepEqual(await request.json(), body);
        return Response.json({ success: true, data: body });
    });
    const result = await setPrivacy({ client: api, body, throwOnError: true });
    assert.deepEqual(result.data.data, body);
});

test("HTTP errors resolve by default and throw on request", async (t) => {
    const body = { success: false, error: "Unavailable" };
    t.mock.method(globalThis, "fetch", async () => Response.json(body, { status: 500 }));
    const result = await getCocClan({ client: api, path: { tag: "#ABC" } });
    assert.equal(result.data, undefined);
    assert.deepEqual(result.error, body);
    await assert.rejects(getRules({ client: api, throwOnError: true }), (error: unknown) => {
        assert.ok(isResponseError(error));
        assert.deepEqual(error.data, body);
        return true;
    });
});

test("an empty error response still carries its HTTP status", async (t) => {
    t.mock.method(globalThis, "fetch", async () => new Response(null, { status: 500, statusText: "Server error" }));
    const result = await getRules({ client: api });
    assert.equal(result.data, undefined);
    assert.deepEqual(result.error, { status: 500, statusText: "Server error" });
});
