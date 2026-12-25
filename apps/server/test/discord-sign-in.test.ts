import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { test } from "node:test";
import { Pool } from "pg";
import "dotenv/config";

type Profile = { id: string; username: string; email: string | null; verified: boolean };

test("Discord sign-ins when an email changes hands", async (t) => {
    assert.ok(process.env.JPA_DATABASE_URL, "Set JPA_DATABASE_URL to a development database.");
    const schema = "sign_in_test_" + crypto.randomUUID().replaceAll("-", "");
    const pool = new Pool({ connectionString: process.env.JPA_DATABASE_URL, options: `-c search_path=${schema}` });
    await pool.query(`create schema ${schema}`);
    t.after(async () => {
        await pool.query(`drop schema ${schema} cascade`);
        await pool.end();
    });
    for (const file of readdirSync("drizzle")
        .filter((name) => name.endsWith(".sql"))
        .sort()) {
        await pool.query(readFileSync(`drizzle/${file}`, "utf8").replaceAll('"public".', `"${schema}".`));
    }
    const rows = async (sql: string, ...params: unknown[]) => (await pool.query(sql, params)).rows;

    const server = { offline: false };
    Object.assign(globalThis, { pool });
    const mocks = {
        "lib/db/index": `import {drizzle} from "drizzle-orm/node-postgres"; import * as schema from "./schema"; export const db=drizzle({client:globalThis.pool,schema})`,
        "lib/audit": `export const logActionForActor=()=>{}; export const diffFields=()=>[]; export const entity=()=>({}); export const userEntity=()=>({})`,
    };
    const hooks = registerHooks({
        load(url, ctx, next) {
            for (const [key, source] of Object.entries(mocks)) {
                if (url.endsWith(`/${key}.ts`)) return { source, format: "module", shortCircuit: true };
            }
            return next(url, ctx);
        },
    });
    t.after(() => hooks.deregister());

    let profile: Profile;
    t.mock.method(globalThis, "fetch", async (input: string | URL | Request) => {
        const url = input instanceof Request ? input.url : String(input);
        if (server.offline) throw new Error("offline");
        if (url.endsWith("/oauth2/token")) return Response.json({ access_token: "token", token_type: "Bearer", expires_in: 600 });
        if (decodeURIComponent(url).endsWith("/users/@me"))
            return Response.json({ ...profile, discriminator: "0", avatar: null, global_name: profile.username });
        throw new Error("Unexpected request to " + url);
    });

    const { auth, handleAuth } = await import("../src/lib/auth");
    const { redis } = await import("../src/lib/redis");
    t.after(() => redis.disconnect());
    const { deleteUserRecords } = await import("../src/lib/db/functions");
    const { baseURL } = await auth.$context;
    const origin = new URL(process.env.JPA_APP_URL!).origin;

    async function signIn(next: Profile) {
        profile = next;
        const landing = origin + "/auth/popup";
        const start = await handleAuth(
            new Request(baseURL + "/sign-in/social", {
                method: "POST",
                headers: { "content-type": "application/json", origin },
                body: JSON.stringify({ provider: "discord", callbackURL: landing, errorCallbackURL: landing, disableRedirect: true }),
            }),
        );
        const state = new URL((await start.json()).url).searchParams.get("state");
        const cookie = start.headers
            .getSetCookie()
            .map((value) => value.split(";")[0])
            .join("; ");
        const done = await handleAuth(new Request(`${baseURL}/callback/discord?code=code&state=${state}`, { headers: { cookie } }));
        assert.equal(done.status, 302, "a visitor must never see a raw error");
        const location = new URL(done.headers.get("location")!);
        assert.equal(location.origin + location.pathname, landing);
        return location.searchParams.get("error");
    }
    const person = async (discordId: string) =>
        (await rows(`select u.* from "user" u join account a on a.user_id=u.id where a.account_id=$1`, discordId))[0];
    const discord = (id: string, email: string | null, verified = true): Profile => ({ id, username: "user" + id, email, verified });

    const records = async (id: string) => {
        await pool.query("insert into coc_account_table(discord_user_id, coc_account_tag) values ($1,$2)", [id, "#A" + id]);
        await pool.query("insert into clan_application_table(discord_user_id, coc_account_tag, coc_account_data) values ($1,$2,'{}')", [
            id,
            "#B" + id,
        ]);
        await pool.query("insert into cwl_bonus_table(discord_user_id, season_id) values ($1,1)", [id]);
    };
    const owned = async (id: string) =>
        (
            await Promise.all(
                ["coc_account_table", "clan_application_table", "cwl_bonus_table"].map((table) =>
                    rows(`select 1 from ${table} where discord_user_id=$1`, id),
                ),
            )
        ).map((found) => found.length);
    await pool.query("insert into cwl_season_table(id, name, month, year) values (1,'January 2027','January',2027)");

    await t.test("a used email never opens or changes the account it belongs to", async () => {
        assert.equal(await signIn(discord("1", "Ana@example.test")), null);
        await records("1");
        for (const role of ["unverified", "verified", "admin", "superadmin"]) {
            await pool.query(`update "user" set role=$2 where id=$1`, [(await person("1")).id, role]);
            const before = await person("1");
            assert.equal(await signIn(discord("2", "ana@example.test")), "account_not_linked", role);
            assert.equal(await signIn(discord("2", "ana@example.test", false)), "email_not_verified", role);
            assert.equal(await person("2"), undefined);
            assert.deepEqual(await person("1"), before);
        }
        assert.deepEqual(await owned("1"), [1, 1, 1]);
    });

    await t.test("a new email on the same Discord gets in as a new user", async () => {
        assert.equal(await signIn(discord("2", "ana.new@example.test")), null);
        assert.notEqual((await person("2")).id, (await person("1")).id);
        assert.equal((await person("2")).role, "unverified");
        assert.deepEqual(await owned("2"), [0, 0, 0]);
    });

    await t.test("the email works again once staff remove the old account", async () => {
        await signIn(discord("10", "back@example.test"));
        await records("10");
        assert.equal(await signIn(discord("11", "back@example.test")), "account_not_linked");
        const { internalAdapter, options } = await auth.$context;
        const old = await person("10");
        await options.databaseHooks?.user?.delete?.before?.(old, null);
        await internalAdapter.deleteUser(old.id);
        assert.deepEqual(await owned("10"), [0, 0, 0]);
        assert.equal(await signIn(discord("11", "back@example.test")), null);
        assert.equal((await person("11")).email, "back@example.test");
    });

    await t.test("nobody gets in without a verified email", async () => {
        assert.equal(await signIn(discord("20", null, false)), "email_not_verified");
        assert.equal(await signIn(discord("20", "new@example.test", false)), "email_not_verified");
        assert.equal(await person("20"), undefined);
        assert.equal(await signIn(discord("20", "new@example.test")), null);
        assert.equal(await signIn(discord("20", "new@example.test", false)), "email_not_verified", "members need it too");
    });

    await t.test("a member can change their Discord email", async () => {
        await signIn(discord("30", "one@example.test"));
        await signIn(discord("31", "two@example.test"));
        const [one, two] = [await person("30"), await person("31")];
        assert.equal(await signIn(discord("30", "fresh@example.test")), null);
        assert.equal((await person("30")).email, "fresh@example.test");
        assert.equal(await signIn(discord("30", "two@example.test")), null, "a taken email doesn't lock a member out");
        assert.equal((await person("30")).id, one.id);
        assert.equal((await person("30")).email, "fresh@example.test");
        assert.equal((await person("31")).id, two.id);
        assert.equal((await person("31")).email, "two@example.test");
    });

    await t.test("a banned member can't return with the same email", async () => {
        await signIn(discord("40", "banned@example.test"));
        await pool.query(`update "user" set banned=true where id=$1`, [(await person("40")).id]);
        assert.equal(await signIn(discord("40", "banned@example.test")), "BANNED_USER");
        assert.equal(await signIn(discord("41", "banned@example.test")), "account_not_linked");
    });

    await t.test("a failing Discord ends on a page", async () => {
        server.offline = true;
        assert.equal(await signIn(discord("50", "offline@example.test")), "invalid_code");
        server.offline = false;
    });

    await t.test("removing a user with two Discord accounts removes the records of both", async () => {
        await signIn(discord("60", "double@example.test"));
        const user = await person("60");
        await pool.query("insert into account(id, account_id, provider_id, user_id, updated_at) values ('x','61','discord',$1,now())", [user.id]);
        await records("60");
        await records("61");
        await deleteUserRecords(user.id);
        await pool.query(`delete from "user" where id=$1`, [user.id]);
        assert.deepEqual(
            [await owned("60"), await owned("61")],
            [
                [0, 0, 0],
                [0, 0, 0],
            ],
        );
    });

    assert.deepEqual(await rows("select user_id from account group by user_id having count(*)>1"), []);
});
