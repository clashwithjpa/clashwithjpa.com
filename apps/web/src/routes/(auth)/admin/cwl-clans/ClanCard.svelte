<script lang="ts">
    import ClanBadge from "#lib/components/ClanBadge.svelte";
    import CopyTag from "#lib/components/grid/CopyTag.svelte";
    import TownHall from "#lib/components/ui/TownHall.svelte";
    import type { Roster } from "#lib/utils/roster.js";
    import ClanLeader from "./ClanLeader.svelte";
    import type { CwlClan } from "./clans";
    import JoinStatus from "./JoinStatus.svelte";
    import OtherTownHalls from "./OtherTownHalls.svelte";

    let {
        clan,
        roster,
        index,
        onOpen,
        onRetry,
    }: { clan: CwlClan; roster: Roster | undefined; index: number; onOpen: () => void; onRetry: () => void } = $props();

    const SHOWN_LEVELS = 4;
    const others = $derived(clan.townHalls.slice(SHOWN_LEVELS));
</script>

<article
    class="stagger-card relative flex min-w-0 flex-col gap-3.5 overflow-hidden rounded-3xl bg-taupe-900 p-4 transition-colors duration-200 hover:bg-taupe-800/70"
    style="--i:{index}"
>
    <button
        type="button"
        class="absolute inset-0 rounded-3xl outline-none focus-visible:ring-2 focus-visible:ring-taupe-400/70 focus-visible:ring-inset"
        aria-label="See who is in {clan.cocClanName}"
        onclick={onOpen}
    ></button>
    <div class="pointer-events-none relative flex flex-col gap-3.5">
        <div class="flex items-center gap-3">
            <ClanBadge src={clan.cocClanBadge} class="size-12" />
            <div class="flex min-w-0 flex-1 flex-col">
                <h3 class="truncate font-semibold text-taupe-50">{clan.cocClanName}</h3>
                <CopyTag value={clan.cocClanTag} class="pointer-events-auto w-fit max-w-full" />
            </div>
            <p class="flex shrink-0 items-baseline gap-1 text-xs text-taupe-400">
                <span class="text-2xl leading-none font-bold text-taupe-50 tabular-nums">{clan.placed.length}</span>placed
            </p>
        </div>
        <JoinStatus {clan} {roster} {onRetry} />
        <div class="flex h-7 items-center gap-2.5 text-xs text-taupe-300 tabular-nums">
            {#each clan.townHalls.slice(0, SHOWN_LEVELS) as { townHall, count } (townHall)}
                <span
                    class="pointer-events-auto flex items-center gap-0.5"
                    data-tip="{count} at {townHall ? `Town Hall ${townHall}` : 'an unknown Town Hall'}"
                >
                    <TownHall level={townHall} class="size-7" />{count}
                </span>
            {/each}
            {#if others.length}<span class="pointer-events-auto"><OtherTownHalls townHalls={others} /></span>{/if}
        </div>
        <ClanLeader {clan} />
    </div>
</article>
