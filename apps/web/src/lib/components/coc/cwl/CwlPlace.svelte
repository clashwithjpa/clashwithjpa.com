<script lang="ts">
    import Icon from "#lib/components/ui/Icon.svelte";
    import { cn, getOrdinal } from "#lib/utils.js";
    import { warLeagueUrl } from "#lib/utils/game.js";
    import TablerArrowDown from "~icons/tabler/arrow-down";
    import TablerArrowUp from "~icons/tabler/arrow-up";
    import type { CwlClan } from "./cwl";

    let { clan }: { clan: CwlClan } = $props();

    const league = $derived(warLeagueUrl(clan.league));
</script>

<div class="flex min-w-0 flex-wrap items-center justify-between gap-x-3 gap-y-1 font-coc text-sm">
    <span class="flex min-w-0 items-center gap-1.5 text-parchment/85">
        {#if league}<img src={league} alt="" class="size-6 shrink-0 object-contain" />{/if}
        <span class="truncate">{clan.league}</span>
    </span>
    {#if clan.place}
        <span class="flex shrink-0 items-center gap-1.5 font-bold text-white text-outline">
            {#if clan.zone}
                <span
                    class={cn("flex", clan.zone === "up" ? "text-[#b9f07a]" : "text-[#ff8a75]")}
                    role="img"
                    aria-label={clan.zone === "up" ? "On course to go up" : "On course to go down"}
                    data-tip={clan.zone === "up" ? "On course to go up a league" : "On course to go down a league"}
                >
                    {#if clan.zone === "up"}<TablerArrowUp class="size-4" />{:else}<TablerArrowDown class="size-4" />{/if}
                </span>
            {/if}
            {getOrdinal(clan.place)} of {clan.groupSize}
            <span class="flex items-center gap-1 tabular-nums"><Icon name="star" class="size-4" />{clan.stars}</span>
        </span>
    {/if}
</div>
