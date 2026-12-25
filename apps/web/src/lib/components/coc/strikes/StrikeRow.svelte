<script lang="ts">
    import { formatShortDate } from "#lib/components/coc/war-log/warLog.js";
    import CocMeter from "#lib/components/ui/coc/CocMeter.svelte";
    import TownHall from "#lib/components/ui/TownHall.svelte";
    import { cn } from "#lib/utils.js";
    import { prefersReducedMotion } from "svelte/motion";
    import { slide } from "svelte/transition";
    import TablerChevronDown from "~icons/tabler/chevron-down";
    import LinkedMember from "./LinkedMember.svelte";
    import { atLimit, points, type StrikePlayer } from "./strikes";

    let { player, kickAt }: { player: StrikePlayer; kickAt: number } = $props();

    const uid = $props.id();
    let open = $state(false);

    const tone = $derived(atLimit(player, kickAt) ? "red" : player.total >= kickAt / 2 ? "orange" : "green");
    const latest = $derived(player.entries.find((e) => e.points > 0));
</script>

<li class="overflow-hidden rounded-2xl coc-plank">
    <button
        type="button"
        aria-expanded={open}
        aria-controls={uid}
        onclick={() => (open = !open)}
        class="group flex w-full cursor-pointer items-center gap-3 p-3 text-left font-coc transition-colors duration-200 hover:bg-white/5"
    >
        <TownHall level={player.townHall} class="size-10" />
        <span class="flex min-w-0 flex-1 flex-col gap-1.5 md:flex-row md:items-center md:gap-3">
            <span class="flex min-w-0 flex-col md:flex-1">
                <span class="flex items-center justify-between gap-2">
                    <span class="truncate font-bold text-white text-outline">{player.name}</span>
                    {#if player.member}<LinkedMember member={player.member} class="max-w-1/2 shrink-0 md:hidden" />{/if}
                </span>
                {#if latest}
                    <span class="truncate text-xs text-parchment/70">{latest.reason}{latest.context ? ` · ${latest.context}` : ""}</span>
                {/if}
            </span>
            {#if player.member}<LinkedMember member={player.member} class="hidden w-44 shrink-0 md:flex" />{/if}
            <CocMeter
                value={player.total}
                max={kickAt}
                text="{points(player.total)} / {points(kickAt)}"
                label="Strikes"
                {tone}
                class="h-6 w-full shrink-0 md:h-7 md:w-44"
            />
        </span>
        <TablerChevronDown
            class={cn("size-5 shrink-0 text-parchment/60 transition-[rotate,color] duration-250 group-hover:text-white", open && "rotate-180")}
        />
    </button>

    {#if open}
        <div id={uid} transition:slide={{ duration: prefersReducedMotion.current ? 0 : 250 }}>
            <ul class="mx-3 mb-3 flex flex-col gap-1.5 rounded-xl p-3 font-coc coc-slot">
                {#each player.entries as entry, i (i)}
                    <li class="flex items-start gap-2 text-sm">
                        <span
                            class={cn(
                                "w-10 shrink-0 text-right font-bold tabular-nums text-outline",
                                entry.points > 0 ? "text-[#ff8a75]" : "text-[#b9f07a]",
                            )}
                        >
                            {entry.points > 0 ? "+" : "−"}{points(Math.abs(entry.points))}
                        </span>
                        <span class="min-w-0 flex-1 text-parchment">
                            {entry.reason}
                            {#if entry.context}<span class="block text-xs wrap-break-word text-parchment/60">{entry.context}</span>{/if}
                        </span>
                        <span class="shrink-0 pt-0.5 text-xs text-parchment/60">{formatShortDate(entry.at)}</span>
                    </li>
                {/each}
            </ul>
        </div>
    {/if}
</li>
