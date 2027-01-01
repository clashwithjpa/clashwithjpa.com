<script lang="ts">
    import CocBtn from "#lib/components/ui/coc/CocBtn.svelte";
    import { cwlHref, hasStarted, inGameHref, warOf, type CwlClan } from "./cwl";
    import CwlPlace from "./CwlPlace.svelte";
    import CwlScore from "./CwlScore.svelte";
    import CwlStatusLine from "./CwlStatusLine.svelte";
    import DayStrip from "./DayStrip.svelte";

    let { clan, now }: { clan: CwlClan; now: number } = $props();

    const war = $derived(warOf(clan));
</script>

<article class="flex h-full flex-col gap-3 rounded-2xl p-3 coc-plank transition-[filter] duration-200 hover:brightness-105 md:p-4">
    <CwlStatusLine {clan} {war} {now} />
    <CwlScore {war} {clan} />
    <div class="mt-auto flex flex-col gap-3">
        <DayStrip days={clan.days.length ? clan.days : Array(7).fill(null)} />
        <CwlPlace {clan} />
        {#if clan.days.length}
            <CocBtn variant="green" size="sm" class="w-full" href={cwlHref(clan.tag)}>
                {war && hasStarted(war) ? "View attacks" : "View line-up"}
            </CocBtn>
        {:else}
            <CocBtn variant="green" size="sm" class="w-full" href={inGameHref(clan.tag)} target="_blank">Open in game</CocBtn>
        {/if}
    </div>
</article>
