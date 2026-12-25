<script lang="ts">
    import Disclosure from "#lib/components/ui/Disclosure.svelte";
    import { TONE_TEXT } from "#lib/components/ui/tones.js";
    import type { Army } from "./community";

    let { army, compact = false }: { army: Army; compact?: boolean } = $props();
    const hasCastle = $derived(army.castle.troops.length + army.castle.spells.length + army.castle.siege.length > 0);
    const detailsLabel = $derived(army.heroes.length ? (hasCastle ? "Heroes & Clan Castle" : "Heroes") : "Clan Castle");
    const inside = $derived(compact ? "bg-taupe-700" : undefined);
    type Unit = { name: string; icon: string | null; count?: number };
</script>

{#snippet tile(unit: Unit, small = false, surface = "bg-taupe-800")}
    <button
        type="button"
        aria-label={unit.name}
        data-tip={unit.name}
        data-tip-tap
        class="relative grid place-items-center outline-none focus-visible:ring-2 focus-visible:ring-taupe-400/70 {surface} {small
            ? 'aspect-square max-w-8 min-w-0 flex-1 rounded-lg'
            : 'size-10 shrink-0 rounded-xl @[420px]:size-11'}"
    >
        <span
            class={[
                "absolute inset-0 flex items-center justify-center overflow-hidden text-center text-[9px] leading-tight text-taupe-300",
                unit.icon && "invisible",
            ]}
        >
            <span class="line-clamp-2 wrap-anywhere">{small ? unit.name.slice(0, 2) : unit.name}</span>
        </span>
        {#if unit.icon}
            <img
                src="https://assets.clashk.ing/{unit.icon}"
                alt={unit.name}
                class="size-full rounded-[inherit] object-contain"
                loading="lazy"
                onerror={(e) => {
                    e.currentTarget.setAttribute("hidden", "");
                    e.currentTarget.previousElementSibling?.classList.remove("invisible");
                }}
            />
        {/if}
        {#if unit.count}<span class="absolute -right-1 -bottom-1 rounded-md bg-taupe-950 px-1 text-[11px] font-semibold text-taupe-100 tabular-nums">
                ×{unit.count}
            </span>{/if}
    </button>
{/snippet}
{#snippet row(label: string, units: Unit[], space?: number | null, surface?: string)}
    {#if units.length}
        <div class="flex min-w-0 flex-col gap-2">
            <div class="flex items-center gap-1.5 text-xs font-medium text-taupe-400">
                {label}{#if space != null}<span class="rounded {surface ?? 'bg-taupe-800'} px-1.5 text-[11px] text-taupe-200 tabular-nums">
                        {space}
                    </span>{/if}
            </div>
            <div class="flex flex-wrap gap-2.5 pb-1">
                {#each units as u, i (i)}{@render tile(u, false, surface)}{/each}
            </div>
        </div>
    {/if}
{/snippet}
{#snippet details()}
    {#if army.heroes.length}
        <div class="grid gap-2 @[312px]:grid-cols-2">
            {#each army.heroes as hero, i (i)}
                <div class={["flex items-center gap-1.5", !compact && "rounded-2xl bg-taupe-800 p-2"]}>
                    {@render tile(hero, false, "bg-taupe-700")}
                    <div class="flex min-w-0 flex-1 flex-col gap-1">
                        <span class="truncate text-xs font-semibold text-taupe-200">
                            {#if hero.id === 2 && hero.mode === 1}
                                <span class="hidden @[380px]:inline">Grand </span>Warden · Air
                            {:else}
                                {hero.name}
                            {/if}
                        </span>
                        <div class="flex gap-1">
                            {#if hero.pet}{@render tile(hero.pet, true, "bg-taupe-700")}{/if}
                            {#each hero.equipment as gear, j (j)}{@render tile(gear, true, "bg-taupe-700")}{/each}
                        </div>
                    </div>
                </div>
            {/each}
        </div>
    {/if}
    {#if hasCastle}
        <div class="flex flex-wrap gap-5">
            {@render row("Clan Castle", army.castle.troops, army.castle.troopSpace, inside)}
            {@render row("CC spells", army.castle.spells, army.castle.spellSpace, inside)}
            {@render row("CC siege", army.castle.siege, null, inside)}
        </div>
    {/if}
{/snippet}

<div class="@container flex min-w-0 flex-col gap-3">
    {#if army.unknown.length}<p class="text-xs {TONE_TEXT.amber}">Some units are unknown. The original link includes the full army.</p>{/if}
    {@render row("Troops", army.main.troops, army.main.troopSpace)}
    <div class="flex flex-wrap gap-5">
        {@render row("Spells", army.main.spells, army.main.spellSpace)}
        {@render row("Siege", army.main.siege)}
    </div>
    {#if !compact}
        {@render details()}
    {:else if army.heroes.length || hasCastle}
        <Disclosure>
            {#snippet label()}
                <span>{detailsLabel}</span>
                <span class="ml-auto flex -space-x-1" aria-hidden="true">
                    {#each army.heroes as hero, i (i)}
                        {#if hero.icon}<img
                                src="https://assets.clashk.ing/{hero.icon}"
                                alt=""
                                loading="lazy"
                                class="size-6 rounded-full bg-taupe-700 object-contain"
                                onerror={(e) => e.currentTarget.setAttribute("hidden", "")}
                            />{/if}
                    {/each}
                </span>
            {/snippet}
            <div class="@container flex flex-col gap-3">{@render details()}</div>
        </Disclosure>
    {/if}
</div>
