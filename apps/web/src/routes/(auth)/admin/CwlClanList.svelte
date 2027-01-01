<script lang="ts">
    import ClanBadge from "#lib/components/ClanBadge.svelte";
    import JoinBar from "#lib/components/cwl/JoinBar.svelte";
    import FillGrid from "#lib/components/ui/FillGrid.svelte";
    import { TONE_TEXT } from "#lib/components/ui/tones.js";
    import type { GetAnalyticsCwlProgressResponse, GetAnalyticsCwlSeasonOverviewResponse } from "@repo/clashofclans-client";
    import SolarHourglass from "~icons/solar/hourglass-bold-duotone";

    let {
        clans,
        assigned,
        unassigned,
        live,
        progress,
    }: {
        clans: GetAnalyticsCwlSeasonOverviewResponse["data"]["byClan"];
        assigned: number;
        unassigned: number;
        live: boolean;
        progress: GetAnalyticsCwlProgressResponse["data"] | null | undefined;
    } = $props();

    const ZONES = {
        up: { tone: TONE_TEXT.green, label: "Promotion" },
        down: { tone: TONE_TEXT.red, label: "Demotion" },
    };

    const byTag = $derived(new Map(live ? progress?.clans.map((clan) => [clan.tag, clan]) : []));
    const rows = $derived(clans.map((clan) => ({ ...clan, now: byTag.get(clan.tag) })).sort((a, b) => a.name.localeCompare(b.name)));
    type Row = (typeof rows)[number];
    const gap = (row: Row) => (row.now?.joined == null ? -1 : row.count - row.now.joined);

    const groups = $derived.by(() => {
        const {
            started = [],
            waiting = [],
            lost = [],
        } = Object.groupBy(rows, ({ now }) => (now?.lost ? "lost" : now?.started ? "started" : "waiting"));
        waiting.sort((a, b) => gap(b) - gap(a));
        started.sort((a, b) => (a.now?.war?.place ?? 99) - (b.now?.war?.place ?? 99) || gap(b) - gap(a));
        return [
            { title: "Not started yet", rows: waiting },
            { title: "CWL started", rows: started },
            { title: "No results", rows: lost },
        ].filter((group) => group.rows.length);
    });

    const wars = $derived(rows.flatMap((row) => row.now?.war ?? []));
    const missed = $derived(wars.reduce((sum, war) => sum + war.missed, 0));
    const finished = $derived(wars.every((war) => war.over));

    const checked = $derived(rows.filter((row) => row.now?.joined != null));
    const waiting = $derived(checked.filter((row) => !row.now!.started));
    const counted = $derived(waiting.length ? waiting : checked);
    const placed = $derived(counted.reduce((sum, row) => sum + row.count, 0));
    const joined = $derived(counted.reduce((sum, row) => sum + row.now!.joined!, 0));

    const ordinal = (n: number) => `${n}${["th", "st", "nd", "rd"][n < 4 ? n : 0]}`;
</script>

{#snippet headline(value: string | number, text: string)}
    <p class="flex items-baseline gap-2 text-sm text-taupe-400">
        <span class="text-3xl leading-none font-bold text-taupe-50 tabular-nums">{value}</span>{text}
    </p>
{/snippet}

{#snippet card({ name, league, badge, count, now }: Row)}
    {const war = $derived(now?.war)}
    {const zone = $derived(war?.zone ? ZONES[war.zone] : null)}
    <li class="flex flex-col gap-2 rounded-2xl bg-taupe-800 px-3 py-2.5">
        <div class="flex items-center gap-2.5">
            <ClanBadge src={badge} class="size-9" />
            <div class="flex min-w-0 flex-1 flex-col">
                <span class="truncate text-sm font-medium text-taupe-100">{name}</span>
                <span class="truncate text-xs text-taupe-400">{league || "Unranked"}</span>
            </div>
            <span class="text-xl leading-none font-bold text-taupe-50 tabular-nums">
                {#if war}{ordinal(war.place)}{:else if now?.lost}–{:else if now?.joined != null}{now.joined}<span
                        class="text-sm font-medium text-taupe-400"
                    >
                        /{count}
                    </span>{:else}{count}{/if}
            </span>
        </div>
        {#if war}
            <div class="flex h-4 items-center gap-3 text-xs whitespace-nowrap text-taupe-400 tabular-nums">
                <span><span class="font-semibold text-taupe-100">{war.stars}</span> stars</span>
                {#if war.missed}<span class="font-medium {TONE_TEXT.red}">{war.missed} missed</span>{/if}
                {#if zone}<span class="ml-auto font-medium {zone.tone}">{zone.label}</span>{/if}
            </div>
        {:else if now?.lost}
            <span class="text-xs text-taupe-400">{count} placed, but the game no longer has the results</span>
        {:else if live && progress !== null}
            <JoinBar joined={now?.joined ?? null} placed={count} />
            <div class="flex h-4 items-center text-xs text-taupe-400 tabular-nums">
                {#if now?.joined != null}
                    {const missing = $derived(count - now.joined)}
                    {const left = $derived(missing ? `${missing} ${now.started ? "not in CWL" : "still to join"}` : "Everyone's in")}
                    {now.extra ? `${left}, ${now.extra} extra` : left}
                {:else if progress}
                    <span class={TONE_TEXT.red}>Couldn't check who joined</span>
                {:else}
                    <span class="h-3 w-32 skeleton"></span>
                {/if}
            </div>
        {/if}
    </li>
{/snippet}

<div class="flex flex-col gap-3">
    <div class="flex min-h-7.5 items-end">
        {#if wars.length}
            {const attacks = $derived(`${missed} ${missed === 1 ? "attack" : "attacks"} missed`)}
            {#if finished}
                {@render headline("Finished", attacks)}
            {:else}
                {@render headline(`Day ${Math.max(...wars.map((war) => war.day))}`, `of ${wars[0].days}, ${attacks} so far`)}
            {/if}
        {:else if live && progress === undefined}
            <span class="h-6 w-56 skeleton" role="status" aria-label="Checking who joined"></span>
        {:else if checked.length && !waiting.length}
            {@render headline(joined, `of ${placed} placed are in CWL`)}
        {:else if joined < placed}
            {@render headline(placed - joined, `of ${placed} still have to join`)}
        {:else if checked.length}
            {@render headline(placed, "placed, and everyone has joined")}
        {:else}
            {@render headline(assigned, assigned === 1 ? "account placed" : "accounts placed")}
        {/if}
    </div>
    {#if live && !wars.length && progress !== null && !rows.every((row) => row.now?.lost)}
        <JoinBar joined={checked.length ? joined : null} {placed} class="h-2" />
    {/if}
    {#if unassigned}
        <p class="flex items-center gap-1.5 text-sm text-taupe-400">
            <SolarHourglass class="size-5 {TONE_TEXT.amber}" /><span class="font-semibold text-taupe-100 tabular-nums">{unassigned}</span>
            {live ? "waiting for a clan" : "never got a clan"}
        </p>
    {/if}
</div>

{#each groups as { title, rows } (title)}
    <section aria-label={title} class="flex flex-col gap-2">
        {#if groups.length > 1}
            <h3 class="flex gap-1.5 text-xs font-medium text-taupe-300">{title}<span class="text-taupe-500 tabular-nums">{rows.length}</span></h3>
        {/if}
        <FillGrid count={rows.length} min={240}>
            {#each rows as row (row.tag)}{@render card(row)}{/each}
        </FillGrid>
    </section>
{/each}
