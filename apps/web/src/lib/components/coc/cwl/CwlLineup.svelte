<script lang="ts">
    import Stars from "#lib/components/coc/war-log/Stars.svelte";
    import TownHall from "#lib/components/ui/TownHall.svelte";
    import { cn } from "#lib/utils.js";
    import type { Fighter } from "./cwl";

    let { lineup, state }: { lineup: Fighter[]; state: string } = $props();

    const shown = $derived(state === "inWar" ? lineup.toSorted((a, b) => Number(!!a.attack) - Number(!!b.attack)) : lineup);
</script>

<ul class="grid gap-1.5 font-coc md:grid-cols-2">
    {#each shown as { tag, name, townHall, position, attack } (tag)}
        <li class="flex min-w-0 items-center gap-2 rounded-xl py-1.5 pr-3 pl-2 coc-slot">
            <span class="w-5 shrink-0 text-center text-xs text-parchment/60 tabular-nums">{position}</span>
            <TownHall level={townHall} class="size-8" />
            <span class="min-w-0 flex-1 truncate text-sm font-bold text-white text-outline">{name}</span>
            {#if attack}
                <span class="flex shrink-0 items-center gap-1.5">
                    <Stars stars={attack.stars} />
                    <span class="w-10 text-right text-xs text-parchment/80 tabular-nums">{attack.destruction}%</span>
                </span>
            {:else if state !== "preparation"}
                <span class={cn("shrink-0 text-xs font-bold", state === "inWar" ? "text-[#ffcd6a]" : "text-[#ff8a75]")}>
                    {state === "inWar" ? "Yet to attack" : "Missed"}
                </span>
            {/if}
        </li>
    {/each}
</ul>
