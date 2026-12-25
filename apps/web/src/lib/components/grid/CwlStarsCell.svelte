<script lang="ts">
    import RawPopup from "#lib/components/ui/RawPopup.svelte";
    import { TONE } from "#lib/components/ui/tones.js";
    import { cn } from "#lib/utils.js";
    import SolarArrowRight from "~icons/solar/arrow-right-linear";
    import SolarStar from "~icons/solar/star-bold-duotone";

    type Detail = {
        round: number;
        stars: number;
        destruction: number;
        position: number;
        defenderName: string;
        defenderTh: number;
        defenderPosition: number;
        firstOpenPosition: number | null;
    };

    let {
        stars = null,
        attacks = 0,
        details = [],
        loading = false,
        stealRounds = [],
    }: { stars?: number | null; attacks?: number; details?: Detail[]; loading?: boolean; stealRounds?: number[] } = $props();
</script>

{#if stars === null && loading}
    <span class="block h-3.5 w-10 skeleton"></span>
{:else if stars === null}
    <span class="text-taupe-500">-</span>
{:else if details.length === 0}
    <span class="flex items-center gap-1 text-sm font-medium text-taupe-300 tabular-nums">
        <SolarStar class="size-3.5 text-amber-400" />
        {stars}
    </span>
{:else}
    <RawPopup class="-ml-2" contentClass="p-2" maxWidth="max-w-xs" label="{stars} stars, show attacks">
        {#snippet trigger()}
            <span
                class="flex items-center gap-1 rounded-xl px-2 py-1 text-sm font-medium text-taupe-100 tabular-nums transition-colors duration-200 hover:bg-taupe-800"
            >
                <SolarStar class="size-3.5 text-amber-400" />
                {stars}
            </span>
        {/snippet}
        <div class="flex w-68 flex-col gap-1">
            <div class="flex items-center gap-1 px-2 pt-1 pb-1 text-xs font-medium text-taupe-400">
                {attacks}/7 attacks · {stars}
                <SolarStar class="size-3 shrink-0" />
            </div>
            {#each details as d (d.round)}
                <div class="flex items-center justify-between gap-3 rounded-xl px-2 py-1.5 text-xs odd:bg-taupe-700/40">
                    <div class="flex min-w-0 flex-col">
                        <span class="flex items-center gap-1 font-medium text-taupe-100">
                            R{d.round} · #{d.position}
                            <SolarArrowRight class="size-3 shrink-0 text-taupe-400" />
                            #{d.defenderPosition}
                            {#if stealRounds.includes(d.round)}
                                <span
                                    class={cn("ml-1 rounded-md px-1.5 text-[0.625rem]", TONE.amber)}
                                    data-tip="#{d.firstOpenPosition} was still untouched"
                                >
                                    star steal
                                </span>
                            {/if}
                        </span>
                        <span class="truncate text-taupe-400">{d.defenderName} · TH{d.defenderTh} · {d.destruction}%</span>
                    </div>
                    <span class="flex shrink-0 items-center gap-0.5 font-semibold text-taupe-100">
                        {d.stars}<SolarStar class="size-3 text-amber-400" />
                    </span>
                </div>
            {/each}
        </div>
    </RawPopup>
{/if}
