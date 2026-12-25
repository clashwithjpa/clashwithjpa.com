<script lang="ts">
    import HoverCard from "#lib/components/ui/HoverCard.svelte";
    import TownHall from "#lib/components/ui/TownHall.svelte";
    import { overlayScrollbar } from "#lib/utils/overlayScrollbar.js";

    let { townHalls }: { townHalls: { townHall: number; count: number }[] } = $props();

    const total = $derived(townHalls.reduce((n, t) => n + t.count, 0));
</script>

<HoverCard contentClass="w-56 overflow-hidden p-0">
    {#snippet trigger()}
        <span class="text-taupe-400 transition-colors hover:text-taupe-50">+{total}</span>
    {/snippet}
    <div class="flex h-11 items-center px-4.5 text-xs font-semibold text-taupe-50">{total} more {total === 1 ? "player" : "players"}</div>
    <ul {@attach overlayScrollbar} class="flex max-h-72 flex-col overflow-y-auto overscroll-contain p-1.5 pt-0 [--bar-end:1rem]">
        {#each townHalls as { townHall, count } (townHall)}
            <li class="flex h-10 shrink-0 items-center gap-2.5 px-3 text-sm">
                <TownHall level={townHall} class="size-7" />
                <span class="flex-1 text-taupe-300">{townHall ? `Town Hall ${townHall}` : "Not known yet"}</span>
                <span class="font-medium text-taupe-50 tabular-nums">{count}</span>
            </li>
        {/each}
    </ul>
</HoverCard>
