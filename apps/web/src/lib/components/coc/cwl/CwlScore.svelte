<script lang="ts">
    import ClanBadge from "#lib/components/coc/strikes/ClanBadge.svelte";
    import { pct } from "#lib/components/coc/war-log/warLog.js";
    import CocMeter from "#lib/components/ui/coc/CocMeter.svelte";
    import Icon from "#lib/components/ui/Icon.svelte";
    import { cn } from "#lib/utils.js";
    import { attacksLeft, hasStarted, type CwlClan, type CwlWar } from "./cwl";

    let { war, clan }: { war: CwlWar | null; clan: CwlClan } = $props();

    const left = $derived(war ? attacksLeft(war) : 0);
</script>

{#snippet side({ name, badge, townHalls = [] }: { name: string; badge: string | null; townHalls?: CwlWar["clan"]["townHalls"] })}
    <div class="flex min-w-0 flex-col items-center gap-1 self-stretch rounded-xl px-1.5 py-2 text-center coc-slot sm:px-2">
        <ClanBadge src={badge} class="size-12 md:size-14" />
        <span class="line-clamp-2 w-full font-coc text-xs font-bold wrap-break-word text-white text-outline sm:line-clamp-1 sm:text-sm md:text-base">
            {name}
        </span>
        <span class="flex h-4 flex-wrap justify-center gap-x-1.5 overflow-hidden font-coc text-[0.65rem] leading-4 text-parchment/70">
            {#each townHalls.slice(0, 4) as { level, count } (level)}<span>TH{level}×{count}</span>{/each}
        </span>
    </div>
{/snippet}

<div class="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-1.5 md:gap-3">
    {@render side(war?.clan ?? clan)}
    <div class="flex min-w-16 flex-col items-center gap-1 sm:px-1">
        {#if war && hasStarted(war)}
            <div class="flex items-center gap-1 sm:gap-1.5">
                <span class="font-coc text-2xl font-black text-white tabular-nums text-outline sm:text-3xl">{war.clan.stars}</span>
                <Icon name="star" class="size-5 sm:size-7" />
                <span class="font-coc text-2xl font-black text-white tabular-nums text-outline sm:text-3xl">{war.opponent.stars}</span>
            </div>
        {:else}
            <Icon name="labels/clan-war-league" class={cn("size-10", !war && "opacity-50 grayscale")} />
        {/if}
        <span class="font-coc text-xs font-bold tracking-wider text-parchment/70 uppercase sm:tracking-[0.15em]">
            {war ? `${war.size} vs ${war.size}` : "vs"}
        </span>
    </div>
    {#if war}
        {@render side(war.opponent)}
    {:else}
        <div class="flex min-w-0 flex-col items-center gap-1 self-stretch rounded-xl px-1.5 py-2 text-center coc-slot sm:px-2">
            <span class="flex size-12 items-center justify-center font-coc text-4xl font-black text-parchment/35 md:size-14">?</span>
            <span class="font-coc text-xs font-bold text-parchment/60 sm:text-sm md:text-base">
                {clan.status === "unknown" ? "Can't tell right now" : "No opponent yet"}
            </span>
        </div>
    {/if}
</div>

{#if war && hasStarted(war)}
    <div class="grid grid-cols-2 gap-2">
        <CocMeter label="{war.clan.name} destruction" value={war.clan.destruction} max={100} text={pct(war.clan.destruction)} />
        <CocMeter
            label="{war.opponent.name} destruction"
            value={war.opponent.destruction}
            max={100}
            tone="blurple"
            text={pct(war.opponent.destruction)}
        />
        <CocMeter
            label="Attacks used"
            value={war.clan.attacks}
            max={war.size}
            tone="orange"
            text="{war.clan.attacks}/{war.size} attacks{left ? ` · ${left} ${war.state === 'inWar' ? 'left' : 'missed'}` : ''}"
            class="col-span-2"
        />
    </div>
{/if}
