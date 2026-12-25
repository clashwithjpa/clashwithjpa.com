import { strict as assert } from "node:assert";
import { test } from "node:test";
import { isApiKeyAllowedPath } from "../src/lib/api-access";
import { fetchGif, gifSource, gifType, isInternal, previewImage } from "../src/lib/community/gif";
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
test("GIF links must be plain https and stay off the internal network", () => {
    for (const input of ["https://i.giphy.com/JIX9t2j0ZTN9S.gif", "https://tenor.com/view/cat-gif-75532762", "https://example.org/a/b.gif?x=1"]) {
        assert.equal(gifSource(input)?.href, input);
    }
    for (const input of [
        "http://example.org/a.gif",
        "https://example.org:8443/a.gif",
        "https://user@example.org/a.gif",
        "https://127.0.0.1/a.gif",
        "https://2130706433/a.gif",
        "https://0x7f.1/a.gif",
        "https://[::1]/a.gif",
        "https://[::ffff:10.0.0.1]/a.gif",
        "file:///etc/passwd",
    ]) {
        assert.equal(gifSource(input), null, input);
    }
    for (const address of ["127.0.0.1", "10.1.2.3", "172.18.0.2", "192.168.1.1", "169.254.169.254", "100.64.0.1", "0.0.0.0"]) {
        assert.ok(isInternal(address), address);
    }
    assert.equal(isInternal("1.1.1.1"), false);
});
test("a GIF is recognised by its content and a page by its preview image", async () => {
    assert.equal(gifType(Buffer.from("GIF89a______")), "image/gif");
    assert.equal(gifType(Buffer.from("RIFF____WEBPVP8X")), "image/webp");
    assert.equal(gifType(Buffer.from("<svg onload=alert(1)>")), null);
    assert.equal(previewImage('<meta content="https://a.example/x.gif?a=1&amp;b=2" property="og:image">'), "https://a.example/x.gif?a=1&b=2");
    assert.equal(previewImage('<meta property="og:title" content="x">'), null);
    await assert.rejects(fetchGif(gifSource("https://localhost/a.gif")!), /GIF unavailable/);
});
