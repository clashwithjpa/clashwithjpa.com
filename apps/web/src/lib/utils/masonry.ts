import type { Attachment } from "svelte/attachments";
import { scrollParent } from "./infiniteScroll";

export const MASONRY =
    "relative min-w-0 [overflow-anchor:none] *:absolute! *:w-[calc((100%+1rem)/var(--columns)-1rem)] [--columns:1] @[760px]:[--columns:2] @[1200px]:[--columns:3] @[1700px]:[--columns:4]";
const GAP = 16;

function stackUp(spans: number[], starts: number[]) {
    const picks: number[] = [];
    const move = (i: number, column: number) => {
        if (picks[i] !== undefined) starts[picks[i]]! += spans[i]!;
        starts[column]! -= spans[i]!;
        picks[i] = column;
    };
    const unevenness = () => {
        const mean = starts.reduce((sum, start) => sum + start, 0) / starts.length;
        return starts.reduce((sum, start) => sum + (start - mean) ** 2, 0);
    };
    for (let i = spans.length - 1; i >= 0; i--) move(i, starts.lastIndexOf(Math.max(...starts)));

    let best = unevenness();
    for (let round = 0, improved = true; improved && round < 20; round++) {
        improved = false;
        for (let i = 0; i < spans.length; i++) {
            const options = [...starts.keys()].map((column) => [[i, column]]);
            for (let j = i + 1; j < spans.length; j++)
                options.push([
                    [i, picks[j]!],
                    [j, picks[i]!],
                ]);
            for (const option of options) {
                const undo = option.map(([card]) => [card!, picks[card!]!]);
                for (const [card, column] of option) move(card!, column!);
                const next = unevenness();
                if (next < best - 1) {
                    best = next;
                    improved = true;
                    break;
                }
                for (const [card, column] of undo) move(card!, column!);
            }
        }
    }
    return picks;
}

/**
 * Cards added at the top stack upward from the ones already there and the scroll moves by the same amount, so nothing on screen shifts.
 * Set `data-more-above` while newer cards can still arrive. Without it the columns line up at the top.
 */
export const masonry: Attachment<HTMLElement> = (grid) => {
    let placed = new WeakMap<Node, { column: number; top: number }>();
    let columns = 0;
    let starts: number[] = [];

    const slide = (card: HTMLElement, columnsMoved: number, rowsMoved: number) => {
        if ((!columnsMoved && !rowsMoved) || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
        const from = `${columnsMoved * (card.offsetWidth + GAP)}px ${rowsMoved}px`;
        card.animate({ translate: [from, "0px 0px"] }, { duration: 300, easing: "cubic-bezier(0.22, 1, 0.36, 1)" });
    };

    const layout = (displaced?: Set<Node>) => {
        const count = Number(getComputedStyle(grid).getPropertyValue("--columns"));
        if (count !== columns) {
            columns = count;
            placed = new WeakMap();
            starts = Array.from({ length: columns }, () => 0);
        }
        const cards = [...grid.children] as HTMLElement[];
        const moves: Parameters<typeof slide>[] = [];
        const spans = cards.map((card) => card.offsetHeight + GAP);

        const added = Math.max(
            0,
            cards.findIndex((card) => placed.has(card)),
        );
        stackUp(spans.slice(0, added), starts).forEach((column, i) => placed.set(cards[i]!, { column, top: 0 }));
        const grown = -Math.min(...starts);
        starts = starts.map((start) => start + grown);
        const slack = starts;
        if (!grid.hasAttribute("data-more-above")) starts = starts.map(() => 0);

        const heights = [...starts];
        cards.forEach((card, i) => {
            const before = placed.get(card);
            const column = before && !displaced?.has(card) ? before.column : heights.indexOf(Math.min(...heights));
            const top = heights[column]!;
            placed.set(card, { column, top });
            if (before && displaced?.has(card)) moves.push([card, before.column - column, before.top - top]);
            else if (before && slack !== starts) moves.push([card, 0, slack[column]!]);
            heights[column]! += spans[i]!;
            card.style.top = `${top}px`;
            card.style.left = `calc(${column} * (100% + 1rem) / ${columns})`;
        });
        grid.style.height = `${Math.max(0, ...heights.map((height) => height - GAP))}px`;
        if (grown) scrollParent(grid)?.scrollBy({ top: grown, behavior: "instant" });
        for (const move of moves) slide(...move);
    };

    const sizes = new ResizeObserver(() => layout());
    const watch = (records: MutationRecord[] = []) => {
        const displaced = new Set<Node>();
        for (const { removedNodes, nextSibling } of records) {
            if (removedNodes.length) for (let node = nextSibling; node; node = node.nextSibling) displaced.add(node);
        }
        sizes.disconnect();
        sizes.observe(grid);
        for (const card of grid.children) sizes.observe(card);
        layout(displaced);
    };
    const list = new MutationObserver((records) => watch(records));
    list.observe(grid, { childList: true, attributeFilter: ["data-more-above"] });
    watch();

    return () => {
        sizes.disconnect();
        list.disconnect();
    };
};
