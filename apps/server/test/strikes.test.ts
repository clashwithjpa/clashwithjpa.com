import assert from "node:assert/strict";
import { test } from "node:test";
import { AUTO_RULES, balance, checkGames, checkRaid, checkSeason, checkWar, reductionsDue, STARTER_CONFIG, STRIKE_CHECKS } from "@/lib/strikes/rules";
import type { WarAttack, WarMember } from "@/lib/war-log";
import { gameTag } from "@repo/clashofclans-api";

const { rules } = STARTER_CONFIG;
const day = (iso: string) => new Date(`${iso}T00:00:00Z`);
const days = (due: { at: Date; reset: boolean }[]) => due.map(({ at, reset }) => at.toISOString().slice(0, 10) + (reset ? " reset" : ""));

test("a total never drops below zero, and starts over from there", () => {
    const entries = [1, -1, -1, 0.5, 2, -1].map((points, i) => ({ points, createdAt: new Date(i) }));
    const { total, active } = balance(entries);
    assert.equal(total, 1.5);
    assert.deepEqual(
        active.map((e) => e.points),
        [0.5, 2, -1],
    );
});

test("a tag with the letter O means the same account as one with a zero", () => {
    assert.equal(gameTag(" #qvcg88Oyl "), "#QVCG880YL");
    assert.equal(gameTag("QVCG880YL"), "#QVCG880YL");
});

test("every automatic check can be added back after it was removed", () => {
    assert.deepEqual(AUTO_RULES.map((r) => r.check).sort(), [...STRIKE_CHECKS].sort());
});

test("reductions fall on the clan's days, and a reset replaces one", () => {
    const twice = { reduceDays: [1, 15], resetMonths: 2 };
    assert.deepEqual(days(reductionsDue(twice, day("2026-11-20"), day("2027-02-01"))), [
        "2026-12-01",
        "2026-12-15",
        "2027-01-01 reset",
        "2027-01-15",
        "2027-02-01",
    ]);
    assert.deepEqual(days(reductionsDue({ reduceDays: [], resetMonths: 3 }, day("2026-12-20"), day("2027-04-02"))), [
        "2027-01-01 reset",
        "2027-04-01 reset",
    ]);
    assert.deepEqual(reductionsDue({ reduceDays: [], resetMonths: 0 }, day("2026-01-01"), day("2027-01-01")), []);
    assert.deepEqual(reductionsDue(twice, day("2027-01-01"), day("2027-01-01")), []);
});

function war(result: string, hits: [attacker: number, defender: number, stars: number][], size = 5) {
    const clan = Array.from({ length: size }, (_, i) => ({ tag: `#${i + 1}`, name: `P${i + 1}`, th: 16, pos: i + 1, attacks: 0 }) as WarMember);
    const attacks = hits.map(([attacker, defender, stars], order) => {
        const member = clan[attacker - 1]!;
        member.attacks++;
        return {
            order,
            side: "clan",
            attackerTag: member.tag,
            attackerPos: attacker,
            defenderPos: defender,
            attackNo: member.attacks,
            stars,
        } as WarAttack;
    });
    return { result, attacksPerMember: 2, clan, attacks };
}
const summary = (found: ReturnType<typeof checkWar>) => found.map((f) => `${f.playerTag} ${f.rule.id}`);

test("war checks", () => {
    const win = war("win", [
        [1, 1, 3],
        [2, 2, 2],
        [3, 4, 3],
        [4, 4, 3],
        [1, 5, 1],
        [2, 3, 1],
        [3, 3, 3],
    ]);
    // 4 opened on a mirror that was already taken, so only the unused attack counts.
    assert.deepEqual(summary(checkWar(win, rules)), ["#2 mirror-win", "#3 mirror-first", "#4 missed-one", "#5 missed-both"]);

    const lose = war(
        "lose",
        [
            [1, 1, 3],
            [2, 2, 2],
            [3, 3, 2],
            [1, 2, 1],
            [2, 1, 1],
            [3, 1, 1],
        ],
        3,
    );
    assert.deepEqual(summary(checkWar(lose, rules)), ["#1 triple-lose"]);

    const normal = war(
        "win",
        [
            [1, 3, 3],
            [2, 1, 3],
            [3, 2, 1],
            [1, 2, 3],
            [2, 3, 0],
            [3, 1, 0],
        ],
        3,
    );
    assert.deepEqual(checkWar(normal, rules), []);
    assert.deepEqual(checkWar(win, []), []);
});

test("raid, season and Clan Games checks", () => {
    const raider = (tag: string, attacks: number, capitalResourcesLooted: number) => ({ tag, name: tag, attacks, capitalResourcesLooted });
    assert.deepEqual(summary(checkRaid([raider("#1", 6, 23000), raider("#2", 6, 22999), raider("#3", 5, 100)], rules)), [
        "#2 raid-gold",
        "#3 raid-attacks",
    ]);

    const member = (tag: string, donations: number, attacks: number | null) => ({ tag, name: tag, townHall: 16, donations, attacks });
    const season = [member("#1", 10000, null), member("#2", 9999, 120), member("#3", 10000, 119)];
    assert.deepEqual(summary(checkSeason(season, { donations: 10000, attacks: 120 }, rules)), ["#2 donations", "#3 attacks"]);

    const player = (tag: string, score: number) => ({ tag, name: tag, townHall: 16, score });
    const games = checkGames([player("#1", 0), player("#2", 999), player("#3", 1000), player("#4", 10000)], 1000, rules);
    assert.deepEqual(summary(games), ["#2 games-min", "#4 games-max"]);
    assert.ok(games[1]!.rule.points < 0);
});
