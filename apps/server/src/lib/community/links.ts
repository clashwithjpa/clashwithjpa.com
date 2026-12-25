import { parseArmyLink } from "clashofclans.js";
import { fromMarkdown } from "mdast-util-from-markdown";
import z from "zod/v4";

export const parserVersion = "1";
export const dataVersion = "clashofclans.js@5.1.21";
const item = z.object({ id: z.number(), name: z.string(), icon: z.string().nullable() });
const stack = item.extend({ count: z.number() });
const group = z.object({
    troops: z.array(stack),
    siege: z.array(stack),
    spells: z.array(stack),
    troopSpace: z.number().nullable(),
    spellSpace: z.number().nullable(),
});
export const armySchema = z.object({
    heroes: z.array(item.extend({ mode: z.number().nullable(), pet: item.nullable(), equipment: z.array(item) })),
    main: group,
    castle: group,
    unknown: z.array(z.object({ section: z.string(), id: z.number() })),
});
export type Army = z.infer<typeof armySchema>;
export const layoutTypes = ["HV", "WB"] as const;
export const kinds = ["army", "base"] as const;
export const previewSchema = z.object({
    kind: z.enum(kinds),
    link: z.string(),
    townHall: z.number().nullable(),
    layoutType: z.enum(layoutTypes).nullable(),
    army: armySchema.nullable(),
});
type Recipe = NonNullable<ReturnType<typeof parseArmyLink>>;
function unit({ id, name, slug }: { id: number; name: string; slug?: string | null }) {
    return { id: id % 1_000_000, name, icon: slug ?? null };
}
function composition(recipe: Recipe, castle: boolean) {
    const { troops, spells } = castle ? recipe.clanCastle : recipe;
    const regular = troops.filter((t) => t.unit.subCategory !== "siege");
    const siege = troops.filter((t) => t.unit.subCategory === "siege");
    const stacks = (items: Recipe["troops"]) => items.map((t) => ({ ...unit(t.unit), count: t.count }));
    function space(items: Recipe["troops"], section: string) {
        return recipe.unknown.some((x) => x.section === section) ? null : items.reduce((sum, t) => sum + t.unit.housingSpace * t.count, 0);
    }
    return {
        troops: stacks(regular),
        siege: stacks(siege),
        spells: stacks(spells),
        troopSpace: space(regular, castle ? "i" : "u"),
        spellSpace: space(spells, castle ? "d" : "s"),
    };
}

export function decodeArmy(code: string): Army | null {
    if (!/^(?:[hidus][0-9xmpe_]+(?:-[0-9xmpe_]+)*-?)+$/.test(code) || /\d{7}/.test(code)) return null;
    const sections = code.match(/[hidus]/g) ?? [];
    if (new Set(sections).size !== sections.length) return null;
    const recipe = parseArmyLink(code);
    if (!recipe) return null;
    // parseArmyLink omits the mode marker from hero loadouts.
    const modes = new Map<number, number>();
    for (const m of (code.match(/h([^idus]+)/)?.[1] ?? "").matchAll(/(?:^|-)(\d+)m(\d+)/g)) modes.set(Number(m[1]), Number(m[2]));
    return {
        heroes: recipe.heroes.map((h) => ({
            ...unit(h.unit),
            mode: modes.get(h.unit.id % 1_000_000) ?? null,
            pet: h.pet ? unit(h.pet) : null,
            equipment: h.equipment.map(unit),
        })),
        main: composition(recipe, false),
        castle: composition(recipe, true),
        unknown: recipe.unknown,
    };
}

export function storedArmy(row: { armyCode: string | null; army: Army | null; parserVersion: string | null; dataVersion: string | null }) {
    const current = row.parserVersion === parserVersion && row.dataVersion === dataVersion;
    return row.armyCode && !current ? decodeArmy(row.armyCode) : row.army;
}

export function gameLink(code: string | null, layout: string | null) {
    return code
        ? `https://link.clashofclans.com/en?action=CopyArmy&army=${code}`
        : `https://link.clashofclans.com/en/?action=OpenLayout&id=${encodeURIComponent(layout!)}`;
}

export function parseShareLink(input: string) {
    if (input.length > 2048 || !URL.canParse(input)) return null;
    const url = new URL(input);
    if (
        url.protocol !== "https:" ||
        url.origin !== "https://link.clashofclans.com" ||
        url.username ||
        url.password ||
        url.hash ||
        !/^\/(?:[a-z]{2}(?:-[a-z]{2})?\/?)?$/i.test(url.pathname)
    )
        return null;
    const params = url.searchParams;
    if (params.size !== 2) return null;
    const action = params.get("action");
    const armyCode = params.get("army");
    if (action === "CopyArmy" && armyCode) {
        const army = decodeArmy(armyCode);
        if (!army) return null;
        return { kind: "army" as const, armyCode, army, layoutId: null, layoutType: null, townHall: null, link: gameLink(armyCode, null) };
    }
    const layoutId = params.get("id");
    if (action !== "OpenLayout" || !layoutId) return null;
    const match = /^TH([1-9]\d?):(HV|WB):[A-Za-z0-9_-]{16,128}$/.exec(layoutId);
    if (!match) return null;
    return {
        kind: "base" as const,
        layoutId,
        layoutType: match[2] as (typeof layoutTypes)[number],
        townHall: Number(match[1]),
        armyCode: null,
        army: null,
        link: gameLink(null, layoutId),
    };
}

const allowed = new Set(["root", "paragraph", "text", "strong", "emphasis", "list", "listItem", "break"]);
export function validNotes(text: string) {
    if (text.length > 4000 || text.includes("\0")) return false;
    let count = 0;
    function valid(node: { type: string; children?: { type: string }[] }, depth: number): boolean {
        return ++count <= 500 && depth <= 8 && allowed.has(node.type) && (node.children?.every((child) => valid(child, depth + 1)) ?? true);
    }
    return valid(fromMarkdown(text), 0);
}
