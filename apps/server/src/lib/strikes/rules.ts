import type { WarAttack, WarMember } from "@/lib/coc/war-log";

export const STRIKE_CHECKS = [
    "war_missed_one",
    "war_missed_all",
    "war_mirror_first",
    "war_mirror_win",
    "war_triple_lose",
    "raid_attacks",
    "raid_gold",
    "season_donations",
    "season_attacks",
    "games_min",
    "games_max",
] as const;
export type StrikeCheck = (typeof STRIKE_CHECKS)[number];

export type StrikeRule = {
    id: string;
    label: string;
    points: number;
    // Finds players by itself when set, otherwise it's only picked by hand.
    check: StrikeCheck | null;
    target: number | null;
};

export type StrikeConfig = { kickAt: number; rules: StrikeRule[]; reduceDays: number[]; resetMonths: number };
export type StrikeNoticeItem = { playerTag: string; playerName: string; kind: "donations" | "attacks"; value: number; target: number };

const rule = (id: string, points: number, label: string, check: StrikeCheck | null = null, target: number | null = null): StrikeRule => ({
    id,
    label,
    points,
    check,
    target,
});

export const STARTER_CONFIG: StrikeConfig = {
    kickAt: 4,
    reduceDays: [1],
    resetMonths: 2,
    rules: [
        rule("missed-one", 0.5, "Missed one war attack", "war_missed_one"),
        rule("missed-both", 1, "Missed both war attacks", "war_missed_all"),
        rule("mirror-first", 0.5, "Didn't hit mirror first", "war_mirror_first"),
        rule("mirror-win", 1, "Didn't 3★ mirror in a win war", "war_mirror_win"),
        rule("triple-lose", 2, "3★ in a lose war", "war_triple_lose"),
        rule("raid-attacks", 1, "Didn't use all 6 raid attacks", "raid_attacks"),
        rule("raid-gold", 1, "Low capital gold in raids", "raid_gold", 23000),
        rule("donations", 1, "Below the donation requirement", "season_donations"),
        rule("attacks", 1, "Below the attack requirement", "season_attacks"),
        rule("games-min", 1, "Below the Clan Games requirement", "games_min"),
        rule("games-max", -1, "Maxed Clan Games", "games_max", 10000),
        rule("war-base", 2, "War base in an FWA war"),
        rule("fwa-base", 2, "FWA base in a blacklist war"),
        rule("sync", 2, "Missed FWA sync"),
        rule("stolen-mirror", 2, "Hit someone else's mirror before clean-up"),
        rule("town-hall", 2, "Upgraded Town Hall without telling us"),
        rule("left", 1, "Left the clan without asking"),
        rule("no-reply", 1, "Didn't reply to a leader"),
        rule("offline", 1, "Offline 3 days without telling us"),
        rule("clan-rule", 0.5, "Broke a clan rule"),
    ],
};

/** Offered again when a clan removed one. The id has to stay the same, or settled suggestions would come back. */
export const AUTO_RULES = STARTER_CONFIG.rules.filter((r) => r.check);

export type LedgerEntry = { points: number; createdAt: Date };

export function balance<T extends LedgerEntry>(entries: T[]): { total: number; active: T[] } {
    let total = 0;
    let active: T[] = [];
    for (const entry of entries) {
        total = Math.max(0, total + entry.points);
        active = total ? [...active, entry] : [];
    }
    return { total, active };
}

export function reductionsDue(config: Pick<StrikeConfig, "reduceDays" | "resetMonths">, from: Date, to: Date) {
    const due: { at: Date; reset: boolean }[] = [];
    const days = [...new Set([1, ...config.reduceDays])].sort((a, b) => a - b);
    for (let month = new Date(Date.UTC(from.getUTCFullYear(), from.getUTCMonth(), 1)); month <= to;) {
        for (const day of days) {
            const at = new Date(Date.UTC(month.getUTCFullYear(), month.getUTCMonth(), day));
            const reset = day === 1 && config.resetMonths > 0 && month.getUTCMonth() % config.resetMonths === 0;
            if (at > from && at <= to && (reset || config.reduceDays.includes(day))) due.push({ at, reset });
        }
        month = new Date(Date.UTC(month.getUTCFullYear(), month.getUTCMonth() + 1, 1));
    }
    return due;
}

export type Finding = { playerTag: string; playerName: string; townHall: number | null; rule: StrikeRule; detail: string | null };

const byCheck = (rules: StrikeRule[]) => new Map(rules.flatMap((r) => (r.check ? [[r.check, r] as const] : [])));

type War = {
    result: string | null;
    attacksPerMember: number;
    clan: WarMember[];
    attacks: WarAttack[];
};

export function checkWar(war: War, rules: StrikeRule[]): Finding[] {
    const checks = byCheck(rules);
    const hits = war.attacks.filter((a) => a.side === "clan");
    const firsts = hits.filter((a) => a.attackNo === 1);
    const mirrored = firsts.length > 0 && firsts.filter((a) => a.attackerPos === a.defenderPos).length >= firsts.length / 2;
    const found: Finding[] = [];

    for (const m of war.clan) {
        const add = (check: StrikeCheck, detail: string | null) => {
            const r = checks.get(check);
            if (r) found.push({ playerTag: m.tag, playerName: m.name, townHall: m.th, rule: r, detail });
            return !!r;
        };
        const used = `${m.attacks}/${war.attacksPerMember} attacks`;
        if (m.attacks === 0) {
            add("war_missed_all", used);
            continue;
        }
        if (m.attacks < war.attacksPerMember) add("war_missed_one", used);
        if (!mirrored) continue;

        const own = hits.filter((a) => a.attackerTag === m.tag);
        const first = own[0];
        if (!first) continue;
        const onMirror = own.filter((a) => a.defenderPos === m.pos);
        const takenBefore = hits.some((a) => a.defenderPos === m.pos && a.stars === 3 && a.attackerTag !== m.tag && a.order < first.order);
        const best = Math.max(-1, ...onMirror.map((a) => a.stars));

        const missedMirror =
            war.result === "win" && best < 3 && !takenBefore && add("war_mirror_win", best < 0 ? "Never hit mirror" : `${best}★ on mirror`);
        if (!missedMirror && first.defenderPos !== m.pos && !takenBefore)
            add("war_mirror_first", `Opened on #${first.defenderPos}, mirror is #${m.pos}`);
        const triple = own.find((a) => a.stars === 3);
        if (war.result === "lose" && triple) add("war_triple_lose", `3★ on #${triple.defenderPos}`);
    }
    return found;
}

const RAID_ATTACKS = 6;

export function checkRaid(members: { tag: string; name: string; attacks: number; capitalResourcesLooted: number }[], rules: StrikeRule[]): Finding[] {
    const checks = byCheck(rules);
    const attacks = checks.get("raid_attacks");
    const gold = checks.get("raid_gold");
    return members.flatMap((m) => {
        const player = { playerTag: m.tag, playerName: m.name, townHall: null };
        if (m.attacks < RAID_ATTACKS) return attacks ? [{ ...player, rule: attacks, detail: `${m.attacks}/${RAID_ATTACKS} attacks` }] : [];
        if (gold?.target && m.capitalResourcesLooted < gold.target) {
            return [{ ...player, rule: gold, detail: `${amount(m.capitalResourcesLooted)} / ${amount(gold.target)} gold` }];
        }
        return [];
    });
}

export const amount = (n: number) => n.toLocaleString("en-US");

export type SeasonMember = { tag: string; name: string; townHall: number; donations: number; attacks: number | null };

export function checkSeason(members: SeasonMember[], needs: { donations: number; attacks: number }, rules: StrikeRule[]): Finding[] {
    const checks = byCheck(rules);
    return members.flatMap((m) => {
        const player = { playerTag: m.tag, playerName: m.name, townHall: m.townHall };
        const found: Finding[] = [];
        const donations = checks.get("season_donations");
        const attacks = checks.get("season_attacks");
        if (donations && m.donations < needs.donations) {
            found.push({ ...player, rule: donations, detail: `${amount(m.donations)} / ${amount(needs.donations)} donated + received` });
        }
        if (attacks && m.attacks !== null && m.attacks < needs.attacks) {
            found.push({ ...player, rule: attacks, detail: `${amount(m.attacks)} / ${amount(needs.attacks)} attacks won` });
        }
        return found;
    });
}

export function checkGames(members: { tag: string; name: string; townHall: number; score: number }[], need: number, rules: StrikeRule[]): Finding[] {
    const checks = byCheck(rules);
    const min = checks.get("games_min");
    const max = checks.get("games_max");
    return members.flatMap((m) => {
        const player = { playerTag: m.tag, playerName: m.name, townHall: m.townHall };
        if (min && m.score > 0 && m.score < need) return [{ ...player, rule: min, detail: `${amount(m.score)} / ${amount(need)} points` }];
        if (max?.target && m.score >= max.target) return [{ ...player, rule: max, detail: `${amount(m.score)} points` }];
        return [];
    });
}
