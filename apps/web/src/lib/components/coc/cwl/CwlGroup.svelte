<script lang="ts">
    import ClanBadge from "#lib/components/coc/strikes/ClanBadge.svelte";
    import Icon from "#lib/components/ui/Icon.svelte";
    import { cn } from "#lib/utils.js";
    import type { Standing } from "./cwl";

    let { standings, tag }: { standings: Standing[]; tag: string } = $props();

    const started = $derived(standings.some((row) => row.place));
    const zones = $derived(new Set(standings.map((row) => row.zone)));
</script>

<ol class="flex flex-col gap-1.5 font-coc">
    {#each standings as row (row.tag)}
        <li
            class={cn("flex min-w-0 items-center gap-2 rounded-xl py-1.5 pr-3 pl-2", row.tag === tag ? "coc-plank" : "coc-slot")}
            aria-current={row.tag === tag ? "true" : undefined}
        >
            {#if started}
                <span
                    class={cn(
                        "w-5 shrink-0 text-center text-sm font-black tabular-nums text-outline",
                        row.zone === "up" ? "text-[#b9f07a]" : row.zone === "down" ? "text-[#ff8a75]" : "text-white",
                    )}
                >
                    {row.place}
                </span>
            {/if}
            <ClanBadge src={row.badge} class="size-8" />
            <span class="min-w-0 flex-1 truncate text-sm font-bold text-white text-outline">{row.name}</span>
            {#if started}
                <span class="flex shrink-0 items-center gap-1 text-sm font-bold text-white tabular-nums text-outline">
                    {row.stars}<Icon name="star" class="size-4" />
                </span>
            {/if}
        </li>
    {/each}
</ol>
{#if zones.has("up") || zones.has("down")}
    <p class="mt-3 flex flex-wrap justify-center gap-x-4 gap-y-1 font-coc text-xs text-parchment/70">
        {#if zones.has("up")}<span><b class="text-[#b9f07a]">Green</b> goes up a league</span>{/if}
        {#if zones.has("down")}<span><b class="text-[#ff8a75]">Red</b> goes down</span>{/if}
    </p>
{:else if !started}
    <p class="mt-3 text-center font-coc text-xs text-parchment/70">Places show up once the first battle day starts.</p>
{/if}
