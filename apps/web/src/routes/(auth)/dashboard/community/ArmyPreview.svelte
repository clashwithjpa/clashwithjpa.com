<script lang="ts">
    import TablerChevronDown from "~icons/tabler/chevron-down";
    import type { Army } from "./community";

    let { army, compact = false }: { army: Army; compact?: boolean } = $props();
    let expanded = $state(false);
    const hasCastle = $derived(army.castle.troops.length + army.castle.spells.length + army.castle.siege.length > 0);
    const detailsLabel = $derived(army.heroes.length ? (hasCastle ? "Heroes & Clan Castle" : "Heroes") : "Clan Castle");
    type Unit = { name: string; icon: string | null; count?: number };
</script>

{#snippet tile(unit: Unit, small = false)}
    <button
        type="button"
        aria-label={unit.name}
        class="group/unit relative grid shrink-0 place-items-center rounded-lg border border-stone-700/60 bg-stone-800 {small
            ? 'size-7 @[420px]:size-8'
            : 'size-10 @[420px]:size-11'}"
    >
        <span
            class={[
                "absolute inset-0 flex items-center justify-center overflow-hidden text-center text-[9px] leading-tight text-stone-300",
                unit.icon && "invisible",
            ]}
        >
            {unit.name}
        </span>
        {#if unit.icon}
            <img
                src="https://assets.clashk.ing/{unit.icon}"
                alt={unit.name}
                class="size-full rounded-lg object-contain"
                loading="lazy"
                onerror={(e) => {
                    e.currentTarget.setAttribute("hidden", "");
                    e.currentTarget.previousElementSibling?.classList.remove("invisible");
                }}
            />
        {/if}
        {#if unit.count}<span
                class="absolute -right-1 -bottom-1 rounded border border-stone-600/70 bg-stone-950 px-1 text-[11px] font-bold text-stone-100 tabular-nums"
            >
                ×{unit.count}
            </span>{/if}
        <span
            class="pointer-events-none absolute -top-8 left-1/2 z-10 hidden w-max -translate-x-1/2 rounded border border-stone-600 bg-stone-950 px-2 py-1 text-xs text-stone-100 group-hover/unit:block group-focus/unit:block"
        >
            {unit.name}
        </span>
    </button>
{/snippet}
{#snippet row(label: string, units: Unit[], space?: number | null)}
    {#if units.length}
        <div class="flex min-w-0 flex-col gap-2">
            <div class="flex items-center gap-1.5 text-xs font-medium text-stone-400">
                {label}{#if space != null}<span class="rounded bg-stone-800 px-1.5 text-[11px] text-stone-200 tabular-nums">{space}</span>{/if}
            </div>
            <div class="flex flex-wrap gap-2.5 pb-1">
                {#each units as u, i (i)}{@render tile(u)}{/each}
            </div>
        </div>
    {/if}
{/snippet}
<div class="@container flex min-w-0 flex-col gap-3">
    {#if army.unknown.length}<p class="text-xs text-amber-300">Some units are unknown. The original link includes the full army.</p>{/if}
    {@render row("Troops", army.main.troops, army.main.troopSpace)}
    <div class="flex flex-wrap gap-5">
        {@render row("Spells", army.main.spells, army.main.spellSpace)}
        {@render row("Siege", army.main.siege)}
    </div>
    {#if compact && (army.heroes.length || hasCastle)}
        <button
            type="button"
            aria-expanded={expanded}
            class="flex cursor-pointer items-center gap-2 rounded-lg bg-stone-950/50 px-3 py-2 text-sm text-stone-300 transition-colors hover:bg-stone-800 hover:text-white"
            onclick={() => (expanded = !expanded)}
        >
            <span>{detailsLabel}</span>
            <span class="ml-auto flex -space-x-1" aria-hidden="true">
                {#each army.heroes as hero, i (i)}
                    {#if hero.icon}<img
                            src="https://assets.clashk.ing/{hero.icon}"
                            alt=""
                            loading="lazy"
                            class="size-6 rounded-full border border-stone-700 bg-stone-800 object-contain"
                            onerror={(e) => e.currentTarget.setAttribute("hidden", "")}
                        />{/if}
                {/each}
            </span>
            <TablerChevronDown class="size-4 shrink-0 transition-transform {expanded ? 'rotate-180' : ''}" />
        </button>
    {/if}
    {#if !compact || expanded}
        {#if army.heroes.length}
            <div class="grid gap-2 @[312px]:grid-cols-2">
                {#each army.heroes as hero, i (i)}
                    <div class="flex items-center gap-1.5 rounded-lg bg-stone-950/50 p-1.5">
                        {@render tile(hero)}
                        <div class="flex min-w-0 flex-col gap-1">
                            <span class="truncate text-xs font-semibold text-stone-200">
                                {#if hero.id === 2 && hero.mode === 1}
                                    <span class="hidden @[380px]:inline">Grand </span>Warden · Air
                                {:else}
                                    {hero.name}
                                {/if}
                            </span>
                            <div class="flex gap-1">
                                {#if hero.pet}{@render tile(hero.pet, true)}{/if}
                                {#each hero.equipment as gear, j (j)}{@render tile(gear, true)}{/each}
                            </div>
                        </div>
                    </div>
                {/each}
            </div>
        {/if}
        {#if hasCastle}
            <div class="flex flex-wrap gap-5 border-t border-stone-700/50 pt-3">
                {@render row("Clan Castle", army.castle.troops, army.castle.troopSpace)}
                {@render row("CC spells", army.castle.spells, army.castle.spellSpace)}
                {@render row("CC siege", army.castle.siege)}
            </div>
        {/if}
    {/if}
</div>
