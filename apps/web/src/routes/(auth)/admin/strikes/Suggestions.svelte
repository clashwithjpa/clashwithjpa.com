<script lang="ts">
    import Button from "#lib/components/ui/Button.svelte";
    import EmptyState from "#lib/components/ui/EmptyState.svelte";
    import Icon from "#lib/components/ui/Icon.svelte";
    import Input from "#lib/components/ui/Input.svelte";
    import { rowTone, TABLE, TABLE_HEAD, TABLE_ROW } from "#lib/components/ui/table/card.js";
    import { cn, formatRelativeTime } from "#lib/utils.js";
    import { slide } from "svelte/transition";
    import SolarEyeClosed from "~icons/solar/eye-closed-bold-duotone";
    import SolarShieldCheck from "~icons/solar/shield-check-bold-duotone";
    import PlayerName from "./PlayerName.svelte";
    import PointsStepper from "./PointsStepper.svelte";
    import { type Suggestion } from "./strikes";

    let {
        groups,
        picked = $bindable(),
        onSkip,
    }: {
        groups: Suggestion[];
        picked: Record<string, number>;
        onSkip: (group: Suggestion, keys: string[]) => void;
    } = $props();

    const ICONS: Record<Suggestion["kind"], string> = {
        war: "labels/attacks",
        raid: "labels/clan-capital",
        season: "labels/donations",
        games: "labels/clan-games",
    };

    let points = $state<Record<string, number>>({});

    function toggle(items: Suggestion["items"], on: boolean) {
        const next = { ...picked };
        for (const { key, points: normal } of items) {
            if (on) next[key] = points[key] ?? normal;
            else delete next[key];
        }
        picked = next;
    }

    function setPoints(key: string, value: number) {
        points[key] = value;
        if (key in picked) picked = { ...picked, [key]: value };
    }
</script>

{#if !groups.length}
    <EmptyState
        icon={SolarShieldCheck}
        tone="green"
        title="Nothing to review"
        text="Missed attacks, unfinished raids and unmet requirements show up here by themselves."
    />
{/if}

<div class="flex flex-col gap-3">
    {#each groups as group (group.id)}
        {const chosen = $derived(group.items.filter((item) => item.key in picked))}
        <section class={TABLE} aria-label={group.title} transition:slide={{ duration: 220 }}>
            <header class={TABLE_HEAD}>
                <Input
                    type="checkbox"
                    aria-label="Pick everyone from {group.title}"
                    checked={chosen.length === group.items.length}
                    indeterminate={chosen.length > 0 && chosen.length < group.items.length}
                    onchange={() => toggle(group.items, chosen.length < group.items.length)}
                />
                <Icon name={ICONS[group.kind]} class="size-7 bg-contain bg-center" />
                <h2 class="truncate text-sm font-semibold text-taupe-50">{group.title}</h2>
                <span class="mr-auto shrink-0 text-xs text-taupe-400">{formatRelativeTime(group.at)}</span>
                <Button
                    size="sm"
                    variant="ghost"
                    class="-mr-2"
                    onclick={() =>
                        onSkip(
                            group,
                            (chosen.length ? chosen : group.items).map((item) => item.key),
                        )}
                >
                    {chosen.length && chosen.length < group.items.length ? `Skip ${chosen.length}` : "Skip all"}
                </Button>
            </header>
            <ul>
                {#each group.items as item (item.key)}
                    {const on = $derived(item.key in picked)}
                    <li
                        class={cn(TABLE_ROW, "flex-wrap gap-y-1 @2xl:flex-nowrap", rowTone(on))}
                        data-avatar-host
                        transition:slide={{ duration: 200 }}
                    >
                        <label class="flex w-full min-w-0 cursor-pointer items-center gap-2.5 @2xl:w-auto @2xl:flex-1 @2xl:gap-4">
                            <Input type="checkbox" id="pick-{item.key}" checked={on} onchange={() => toggle([item], !on)} />
                            <PlayerName player={item.player} class="@2xl:w-56 @2xl:flex-none @3xl:w-72 @5xl:w-96" />
                            <span class="hidden min-w-0 flex-1 flex-col @2xl:flex @4xl:flex-row @4xl:items-center @4xl:gap-4">
                                <span class="truncate text-sm text-taupe-200 @4xl:flex-1">{item.reason}</span>
                                <span class="truncate text-xs text-taupe-400 tabular-nums @4xl:w-44 @4xl:shrink-0">{item.detail}</span>
                            </span>
                        </label>
                        <label for="pick-{item.key}" class="min-w-0 flex-1 cursor-pointer pl-7.5 text-xs text-taupe-300 @2xl:hidden">
                            {item.reason}{#if item.detail}<span class="text-taupe-400">&nbsp;· {item.detail}</span>{/if}
                        </label>
                        <PointsStepper
                            value={picked[item.key] ?? points[item.key] ?? item.points}
                            label={item.player.name}
                            onChange={(value) => setPoints(item.key, value)}
                        />
                        <Button
                            size="sm"
                            variant="ghost"
                            class="-mr-1 px-2 @2xl:-mr-2 @2xl:px-3"
                            aria-label="Skip {item.reason} for {item.player.name}"
                            onclick={() => onSkip(group, [item.key])}
                        >
                            <SolarEyeClosed class="size-4" /><span class="hidden @2xl:inline">Skip</span>
                        </Button>
                    </li>
                {/each}
            </ul>
        </section>
    {/each}
</div>
