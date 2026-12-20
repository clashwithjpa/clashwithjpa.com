import { strict as assert } from "node:assert";
import { test } from "node:test";
import { isApiKeyAllowedPath } from "../src/lib/api-access";
import { decodeArmy, parseShareLink, validNotes } from "../src/lib/community/links";

const army = "https://link.clashofclans.com/en?action=CopyArmy&army=";
const base = "https://link.clashofclans.com/en/?action=OpenLayout&id=";

test("separates siege capacity and preserves hero mode and zero IDs", () => {
    const link = army + "h0p1e8_1-1p3e20_17-2m1p0e4_24-6p11e42_43i1x59-5x5-2x52d1x2-1x109u15x8-8x10-2x6-1x1-1x5-1x23-3x52s1x2-2x5-2x16-1x35";
    const parsed = parseShareLink(link);
    assert.equal(parsed?.link, link);
    assert.equal(parsed?.townHall, null);
    assert.ok(parsed?.army);
    const { main, castle, heroes, unknown } = parsed.army;
    assert.deepEqual(unknown, []);
    assert.deepEqual([main.troopSpace, main.spellSpace, castle.troopSpace, castle.spellSpace], [340, 11, 55, 3]);
    assert.deepEqual([main.siege[0].count, castle.siege[0].count], [3, 2]);
    assert.equal(heroes[2].mode, 1);
    assert.equal(heroes[2].pet?.id, 0);
    assert.deepEqual(
        heroes[2].equipment.map((e) => e.name),
        ["Eternal Tome", "Rage Gem"],
    );
    assert.equal(castle.spells[1].name, "Ice Block Spell");
});
test("legacy and future army codes keep their usable fields", () => {
    assert.equal(decodeArmy("u3x0")?.main.troopSpace, 3);
    const data = decodeArmy("u2x8-1x999999s2x5");
    assert.equal(data?.main.troopSpace, null);
    assert.equal(data?.main.spellSpace, 2);
    assert.equal(data?.unknown[0].id, 999999);
});
test("layout tokens are case sensitive and decoded once", () => {
    for (const type of ["WB", "HV"]) {
        const layout = `TH17:${type}:ABCabc0123_-DEFdef`;
        for (const id of [layout, encodeURIComponent(layout)]) {
            const parsed = parseShareLink(base + id);
            assert.equal(parsed?.layoutId, layout);
            assert.equal(parsed?.layoutType, type);
            assert.equal(parsed?.townHall, 17);
            assert.equal(parsed?.link, base + encodeURIComponent(layout));
        }
        assert.equal(parseShareLink(base + encodeURIComponent(encodeURIComponent(layout))), null);
    }
});
test("rejects malformed, ambiguous and off-site links", () => {
    for (const input of [
        "",
        "u3x8",
        army + "u0x8",
        army + "u2x8u2x7",
        army + "u1x",
        army + "u1x8&army=u2x7",
        army.replace(".com/", ".com.example.org/") + "u1x8",
        army.replace("https://", "https://user@") + "u1x8",
        base + "TH17:WB:short",
        base + "TH17:ZZ:ABCabc0123_-DEFdef",
    ]) {
        assert.equal(parseShareLink(input), null, input);
    }
});
test("notes support strategy steps and reject active content and oversized trees", () => {
    assert.ok(validNotes("**Plan**\n\n1. Deploy *Dragons*\n2. Use Freeze"));
    for (const input of [
        "<b>hi</b>",
        "![picture](https://example.com)",
        "<https://example.com>",
        "[x][1]\n\n[1]: https://example.com",
        "x".repeat(4001),
        "*a* ".repeat(200),
        "# heading",
    ]) {
        assert.equal(validNotes(input), false);
    }
});
test("only the community prefix joins API key access", () => {
    assert.ok(isApiKeyAllowedPath("/community/posts/10/media/full"));
    assert.equal(isApiKeyAllowedPath("/community-other"), false);
    assert.equal(isApiKeyAllowedPath("/upload"), false);
});
