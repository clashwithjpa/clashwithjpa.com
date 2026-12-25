<script lang="ts">
    import Button from "#lib/components/ui/Button.svelte";
    import EmptyState from "#lib/components/ui/EmptyState.svelte";
    import Input from "#lib/components/ui/Input.svelte";
    import { TABLE, TABLE_ROW } from "#lib/components/ui/table/card.js";
    import { TONE, TONE_TEXT } from "#lib/components/ui/tones.js";
    import { cn, formatDate } from "#lib/utils.js";
    import { Collapsible } from "@ark-ui/svelte/collapsible";
    import SolarAltArrowDown from "~icons/solar/alt-arrow-down-linear";
    import SolarMagnifer from "~icons/solar/magnifer-linear";
    import SolarShieldCheck from "~icons/solar/shield-check-bold-duotone";
    import SolarTrash from "~icons/solar/trash-bin-trash-bold-duotone";
    import PlayerName from "./PlayerName.svelte";
    import { pts, signed, type StrikePlayer } from "./strikes";

    let {
        players,
        kickAt,
        onRemove,
        onClear,
    }: {
        players: StrikePlayer[];
        kickAt: number;
        onRemove: (player: StrikePlayer, entry: StrikePlayer["entries"][number]) => void;
        onClear: () => void;
    } = $props();

    let search = $state("");
    const shown = $derived.by(() => {
        const q = search.trim().toLowerCase();
        return players.filter((p) => [p.name, p.tag, p.owner?.name].some((text) => text?.toLowerCase().includes(q)));
    });
    const toneOf = (total: number) => (total >= kickAt ? "red" : total >= kickAt / 2 ? "amber" : "ghost");
    const FILL = { red: "bg-red-500", amber: "bg-amber-400", ghost: "bg-taupe-400" };
</script>

{#if !players.length}
    <EmptyState icon={SolarShieldCheck} tone="green" title="Clean sheet" text="Nobody in this clan has a strike right now." />
{:else}
    <div class="flex flex-col gap-3">
        <div class="flex gap-2">
            <Input type="search" placeholder="Search members" aria-label="Search members" bind:value={search} class="min-w-0 flex-1" />
            <Button variant="danger" onclick={onClear}><SolarTrash class="size-4.5" />Clear all</Button>
        </div>
        <ul class={TABLE}>
            {#each shown as player (player.tag)}
                {const tone = $derived(toneOf(player.total))}
                <li data-avatar-host>
                    <Collapsible.Root lazyMount unmountOnExit>
                        <Collapsible.Trigger
                            class={cn(
                                TABLE_ROW,
                                "group w-full cursor-pointer outline-none hover:bg-taupe-800/60 focus-visible:bg-taupe-800 data-[state=open]:bg-taupe-800",
                            )}
                        >
                            <PlayerName {player} class="@2xl:w-56 @2xl:flex-none @3xl:w-72 @5xl:w-96">
                                <span class="truncate text-xs text-taupe-400 @2xl:hidden">
                                    {player.entries[0]?.reason}{player.entries.length > 1 ? ` and ${player.entries.length - 1} more` : ""}
                                </span>
                            </PlayerName>
                            <span class="hidden min-w-0 flex-1 truncate text-left text-sm text-taupe-200 @2xl:block">
                                {player.entries[0]?.reason}{player.entries.length > 1 ? ` and ${player.entries.length - 1} more` : ""}
                            </span>
                            <span class="hidden h-1.5 w-28 shrink-0 overflow-hidden rounded-full bg-taupe-700 @md:block">
                                <span
                                    class={cn("block h-full rounded-full", FILL[tone])}
                                    style:width="{Math.min(100, (player.total / kickAt) * 100)}%"
                                ></span>
                            </span>
                            <span class={cn("w-16 shrink-0 rounded-lg py-1 text-center text-xs font-semibold tabular-nums", TONE[tone])}>
                                {pts(player.total)} / {pts(kickAt)}
                            </span>
                            <SolarAltArrowDown
                                class="size-4 shrink-0 text-taupe-400 transition-transform duration-200 group-data-[state=open]:rotate-180"
                            />
                        </Collapsible.Trigger>
                        <Collapsible.Content class="collapse-panel">
                            <ul class="bg-taupe-950/30 py-1">
                                {#each player.entries as entry (entry.id)}
                                    <li class="flex min-h-10 items-center gap-2.5 px-3 py-1 text-sm @2xl:gap-4 @2xl:px-4">
                                        <span
                                            class={cn(
                                                "w-8 shrink-0 text-right font-semibold tabular-nums",
                                                TONE_TEXT[entry.points > 0 ? "red" : "green"],
                                            )}
                                        >
                                            {signed(entry.points)}
                                        </span>
                                        <span class="flex min-w-0 flex-1 flex-col">
                                            <span class="text-taupe-100">{entry.reason}</span>
                                            <span class="text-xs text-taupe-400">
                                                {entry.context ? `${entry.context} · ` : ""}{formatDate(entry.at)}
                                            </span>
                                        </span>
                                        {#if !entry.automatic}
                                            <Button
                                                variant="ghost-danger"
                                                size="icon"
                                                tooltip="Remove this strike"
                                                onclick={() => onRemove(player, entry)}
                                            >
                                                <SolarTrash />
                                            </Button>
                                        {/if}
                                    </li>
                                {/each}
                            </ul>
                        </Collapsible.Content>
                    </Collapsible.Root>
                </li>
            {:else}
                <li><EmptyState compact icon={SolarMagnifer} title="No members match that search" /></li>
            {/each}
        </ul>
    </div>
{/if}
