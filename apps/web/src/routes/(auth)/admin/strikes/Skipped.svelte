<script lang="ts">
    import Button from "#lib/components/ui/Button.svelte";
    import Icon from "#lib/components/ui/Icon.svelte";
    import { rowTone, TABLE, TABLE_HEAD, TABLE_ROW } from "#lib/components/ui/table/card.js";
    import { cn, formatRelativeTime } from "#lib/utils.js";
    import { Collapsible } from "@ark-ui/svelte/collapsible";
    import { slide } from "svelte/transition";
    import SolarAltArrowDown from "~icons/solar/alt-arrow-down-linear";
    import SolarEyeClosed from "~icons/solar/eye-closed-bold-duotone";
    import SolarUndo from "~icons/solar/undo-left-round-linear";
    import PlayerName from "./PlayerName.svelte";
    import { KIND_ICONS, type Suggestion } from "./strikes";

    let { groups, onRestore }: { groups: Suggestion[]; onRestore: (group: Suggestion, keys: string[]) => void } = $props();

    const total = $derived(groups.reduce((sum, group) => sum + group.items.length, 0));
</script>

<div transition:slide={{ duration: 220 }}>
    <Collapsible.Root class={TABLE} lazyMount unmountOnExit>
        <Collapsible.Trigger
            class="group flex min-h-11 w-full items-center gap-2.5 px-3 text-sm text-taupe-300 transition-colors duration-200 outline-none hover:bg-taupe-800 hover:text-taupe-50 focus-visible:ring-2 focus-visible:ring-taupe-400/70 focus-visible:ring-inset @2xl:px-4"
        >
            <SolarEyeClosed class="size-5 shrink-0 text-taupe-400" />
            <span class="font-medium">Skipped</span>
            <span class="text-xs text-taupe-400 tabular-nums">{total}</span>
            <SolarAltArrowDown class="ml-auto size-4 shrink-0 transition-transform duration-200 group-data-[state=open]:rotate-180" />
        </Collapsible.Trigger>
        <Collapsible.Content class="collapse-panel">
            {#each groups as group (group.id)}
                <section aria-label="Skipped from {group.title}" transition:slide={{ duration: 200 }}>
                    <header class={TABLE_HEAD}>
                        <Icon name={KIND_ICONS[group.kind]} class="size-7 bg-contain bg-center" />
                        <h2 class="truncate text-sm font-semibold text-taupe-50">{group.title}</h2>
                        <span class="mr-auto shrink-0 text-xs text-taupe-400">{formatRelativeTime(group.at)}</span>
                        {#if group.items.length > 1}
                            <Button
                                size="sm"
                                variant="ghost"
                                class="-mr-2"
                                onclick={() =>
                                    onRestore(
                                        group,
                                        group.items.map((item) => item.key),
                                    )}
                            >
                                Restore all
                            </Button>
                        {/if}
                    </header>
                    <ul>
                        {#each group.items as item (item.key)}
                            <li class={cn(TABLE_ROW, rowTone(false))} data-avatar-host transition:slide={{ duration: 200 }}>
                                <PlayerName player={item.player} class="@2xl:w-56 @2xl:flex-none @3xl:w-72 @5xl:w-96">
                                    <span class="text-xs text-taupe-300 @2xl:hidden">
                                        {item.reason}{#if item.detail}<span class="text-taupe-400">&nbsp;· {item.detail}</span>{/if}
                                    </span>
                                </PlayerName>
                                <span class="hidden min-w-0 flex-1 flex-col @2xl:flex @4xl:flex-row @4xl:items-center @4xl:gap-4">
                                    <span class="truncate text-sm text-taupe-200 @4xl:flex-1">{item.reason}</span>
                                    <span class="truncate text-xs text-taupe-400 tabular-nums @4xl:w-44 @4xl:shrink-0">{item.detail}</span>
                                </span>
                                <Button size="sm" class="bg-taupe-700 hover:bg-taupe-600" onclick={() => onRestore(group, [item.key])}>
                                    <SolarUndo class="size-4" />Restore
                                </Button>
                            </li>
                        {/each}
                    </ul>
                </section>
            {/each}
        </Collapsible.Content>
    </Collapsible.Root>
</div>
