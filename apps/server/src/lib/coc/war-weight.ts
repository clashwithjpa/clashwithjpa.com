import { db } from "@/lib/db";
import { cocAccountTable } from "@/lib/db/schema";
import { report } from "@/lib/sync/engine";
import type { APIPlayer, APIPlayerItem } from "@repo/clashofclans-api";
import { SUPER_TROOPS } from "clashofclans.js";
import { isNotNull, sql } from "drizzle-orm";

/** Town Hall, then the summed levels of heroes, troops, spells and equipment. */
export type Levels = number[];

// The API has no war weights, so these are estimated from the numbers FWA reads in the game.
const MIN_SAMPLES = 40;
const RIDGE = 0.3;
const ROUND_TO = 1000;
const LOW_CAPS: Record<number, number> = { 8: 55_000, 9: 70_000, 10: 90_000 };
const capOf = (townHall: number) => LOW_CAPS[townHall] ?? townHall * 10_000;

export const isPlausible = (weight: number, townHall: number) => townHall > 0 && weight >= capOf(townHall) * 0.5 && weight <= capOf(townHall) * 1.1;

const superTroops = new Set<string>(SUPER_TROOPS);
const sum = (items: APIPlayerItem[] = []) =>
    items.reduce((total, { name, village, level }) => (village === "home" && !superTroops.has(name) ? total + level : total), 0);

export const levelsOf = (player: APIPlayer): Levels => [
    player.townHallLevel,
    sum(player.heroes),
    sum(player.troops),
    sum(player.spells),
    sum(player.heroEquipment),
];

type Model = (levels: Levels) => number;

function solve(rows: { x: number[]; y: number }[]) {
    const size = rows[0]!.x.length;
    const m = Array.from({ length: size }, (_, i) =>
        Array.from({ length: size + 1 }, (_, j) =>
            rows.reduce((total, { x, y }) => total + x[i]! * (j < size ? x[j]! : y), i === j && i ? RIDGE : 0),
        ),
    );
    for (let i = 0; i < size; i++) {
        for (let r = 0; r < size; r++) {
            if (r === i) continue;
            const factor = m[r]![i]! / m[i]![i]!;
            for (let c = i; c <= size; c++) m[r]![c]! -= factor * m[i]![c]!;
        }
    }
    return m.map((row, i) => row[size]! / row[i]!);
}

export function learn(known: { levels: Levels; weight: number }[], everyone: Levels[]): Model | null {
    const samples = known.filter(({ levels, weight }) => isPlausible(weight, levels[0]!));
    if (samples.length < MIN_SAMPLES) return null;
    const best = new Map<number, Levels>();
    for (const levels of everyone)
        best.set(
            levels[0]!,
            (best.get(levels[0]!) ?? levels).map((top, i) => Math.max(top, levels[i]!)),
        );
    const features = (levels: Levels) => {
        const tops = best.get(levels[0]!) ?? levels;
        const [heroes, troops, spells, equipment] = levels.slice(1).map((level, i) => level / (tops[i + 1] || 1)) as [number, number, number, number];
        return [1, heroes, troops, spells, equipment, heroes ** 2, troops ** 2, spells ** 2, levels[0]! / 20];
    };
    const factors = solve(samples.map(({ levels, weight }) => ({ x: features(levels), y: weight / capOf(levels[0]!) })));
    return (levels) => {
        const share = features(levels).reduce((total, x, i) => total + x * factors[i]!, 0);
        return Math.min(1, Math.max(0, share)) * capOf(levels[0]!);
    };
}

export type Weighed = { levels: Levels; fwaWeight: number | null; fwaLevels: Levels | null };

export function weigh(model: Model, { levels, fwaWeight, fwaLevels }: Weighed) {
    const round = (weight: number) => Math.round(weight / ROUND_TO) * ROUND_TO;
    if (!fwaWeight || !fwaLevels) return round(model(levels));
    const gained = Math.max(0, round(model(levels) - model(fwaLevels)));
    return Math.max(fwaWeight, Math.min(capOf(levels[0]!), fwaWeight + gained));
}

let model: Model | null = null;
let updating: Promise<unknown> = Promise.resolve();

export const estimateWeight = (levels: Levels) => (model ? weigh(model, { levels, fwaWeight: null, fwaLevels: null }) : 0);

/** One at a time, or an older run could write its estimates over new FWA numbers. */
export function updateWarWeights() {
    const run = updating.then(recalculate);
    updating = run.catch(() => {});
    return run;
}

async function recalculate() {
    const { id, warWeight, levels, fwaWeight, fwaLevels } = cocAccountTable;
    await db.execute(
        sql`update ${cocAccountTable} set fwa_levels = levels where fwa_weight is not null and fwa_levels is null and levels is not null`,
    );
    const rows = (await db.select({ id, warWeight, levels, fwaWeight, fwaLevels }).from(cocAccountTable).where(isNotNull(levels))).map((row) => ({
        ...row,
        levels: row.levels!,
    }));
    const samples = rows.flatMap((row) => (row.fwaWeight && row.fwaLevels ? [{ levels: row.fwaLevels, weight: row.fwaWeight }] : []));
    model = learn(
        samples,
        rows.flatMap((row) => (row.fwaLevels ? [row.levels, row.fwaLevels] : [row.levels])),
    );
    if (!model) return false;
    const changed = rows.flatMap((row) => {
        const weight = weigh(model!, row);
        return weight === row.warWeight ? [] : [{ id: row.id, weight }];
    });
    if (changed.length)
        await db.execute(sql`
            update ${cocAccountTable} set war_weight = v.weight
            from unnest(${sql.param(changed.map((c) => c.id))}::int[], ${sql.param(changed.map((c) => c.weight))}::int[]) as v(id, weight)
            where ${cocAccountTable.id} = v.id
        `);
    await report("weights", changed.length);
    return true;
}
