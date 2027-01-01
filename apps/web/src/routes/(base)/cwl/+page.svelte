<script lang="ts">
    import {
        attacksLeft,
        hasStarted,
        inGameHref,
        NO_WAR,
        STATUS,
        warOf,
        type CwlClan,
        type CwlClanDetail,
        type CwlStatus,
    } from "#lib/components/coc/cwl/cwl.js";
    import CwlCard from "#lib/components/coc/cwl/CwlCard.svelte";
    import CwlGroup from "#lib/components/coc/cwl/CwlGroup.svelte";
    import CwlLineup from "#lib/components/coc/cwl/CwlLineup.svelte";
    import CwlScore from "#lib/components/coc/cwl/CwlScore.svelte";
    import CwlStatusLine from "#lib/components/coc/cwl/CwlStatusLine.svelte";
    import DayStrip from "#lib/components/coc/cwl/DayStrip.svelte";
    import ClanBadge from "#lib/components/coc/strikes/ClanBadge.svelte";
    import { formatAgo, slugToTag } from "#lib/components/coc/war-log/warLog.js";
    import CocBand from "#lib/components/ui/coc/CocBand.svelte";
    import CocBtn from "#lib/components/ui/coc/CocBtn.svelte";
    import CocPanel from "#lib/components/ui/coc/CocPanel.svelte";
    import CocTabs from "#lib/components/ui/coc/CocTabs.svelte";
    import Icon from "#lib/components/ui/Icon.svelte";
    import Seo from "#lib/components/ui/Seo.svelte";
    import { cn, getOrdinal } from "#lib/utils.js";
    import { browser } from "$app/env";
    import { page } from "$app/state";
    import { getCwlMonitor, getCwlMonitorClan, type GetCwlMonitorResponse } from "@repo/clashofclans-client";
    import { onMount } from "svelte";
    import TablerArrowLeft from "~icons/tabler/arrow-left";

    const REFRESH_MS = 30_000;
    // The server may answer with its last copy while it gets a new one.
    const STALE_MS = 90_000;
    const STALE_REFRESH_MS = 4_000;
    const ORDER: CwlStatus[] = ["inWar", "preparation", "waiting", "ended", "idle", "unknown"];

    let monitor = $state.raw<GetCwlMonitorResponse["data"] | null>(null);
    let detail = $state.raw<CwlClanDetail | null>(null);
    let failed = $state(false);
    let now = $state(Date.now());
    let filter = $state<CwlStatus | "all">("all");
    let pickedDay = $state<number | null>(null);

    // Search params can't be read while prerendering.
    const wanted = $derived(browser ? page.url.searchParams.get("clan") : null);
    const clans = $derived(monitor?.clans ?? []);
    const clan = $derived(clans.find((c) => wanted && c.tag === slugToTag(wanted)) ?? null);
    const tag = $derived(clan?.tag ?? null);
    const picking = $derived(!wanted || (!!monitor && !clan));

    async function load() {
        const res = await getCwlMonitor({}).catch(() => null);
        if (res?.data) monitor = res.data.data;
        failed = !res?.data;
    }

    async function loadClan(of: string) {
        const res = await getCwlMonitorClan({ path: { tag: of } }).catch(() => null);
        if (of === tag && res?.data) detail = res.data.data.clan;
    }

    $effect(() => {
        detail = null;
        pickedDay = null;
        if (tag) void loadClan(tag);
    });

    onMount(() => {
        let asked = Date.now();
        void load();
        const tick = setInterval(() => {
            now = Date.now();
            const stale = monitor && now - Date.parse(monitor.checkedAt) > STALE_MS;
            if (document.hidden || now - asked < (stale ? STALE_REFRESH_MS : REFRESH_MS)) return;
            asked = now;
            void load();
            if (tag) void loadClan(tag);
        }, 1000);
        return () => clearInterval(tick);
    });

    const deadline = (c: CwlClan) => {
        const war = warOf(c);
        return war ? Date.parse(war.state === "preparation" ? war.startTime : war.endTime) : 0;
    };
    const statuses = $derived(ORDER.filter((status) => clans.some((c) => c.status === status)));
    const tabs = $derived([
        { key: "all" as const, label: "All" },
        ...statuses.map((key) => ({ key, label: `${STATUS[key].label} · ${clans.filter((c) => c.status === key).length}` })),
    ]);
    const active = $derived(filter !== "all" && statuses.includes(filter) ? filter : "all");
    const shown = $derived(
        clans
            .filter((c) => active === "all" || c.status === active)
            .toSorted(
                (a, b) =>
                    ORDER.indexOf(a.status) - ORDER.indexOf(b.status) ||
                    deadline(a) - deadline(b) ||
                    a.name.localeCompare(b.name, undefined, { numeric: true }),
            ),
    );

    const day = $derived(pickedDay ?? clan?.day ?? null);
    const war = $derived(clan && day ? clan.days[day - 1] : null);
    const lineup = $derived(day ? (detail?.lineups[day - 1] ?? []) : []);

    const live = $derived(clans.flatMap((c) => (c.status === "inWar" ? (warOf(c) ?? []) : [])));
    const stats = $derived.by(() => {
        const show = (value: string | number) => (monitor ? String(value) : "–");
        if (clan) {
            const won = clan.days.filter((w) => w?.result === "win").length;
            const lost = clan.days.filter((w) => w?.result === "lose").length;
            const missed = clan.days.reduce((n, w) => n + (w?.state === "warEnded" ? attacksLeft(w) : 0), 0);
            return [
                { icon: "trophy", label: "Place", value: clan.place ? `${getOrdinal(clan.place)} of ${clan.groupSize}` : "–" },
                { icon: "star", label: "Stars", value: String(clan.stars) },
                { icon: "labels/clan-war-league", label: "Days won", value: won || lost ? `${won}W ${lost}L` : "–" },
                { icon: "labels/attacks", label: "Missed attacks", value: String(missed) },
            ];
        }
        return [
            { icon: "labels/clan-war-league", label: "Clans", value: show(clans.length) },
            { icon: "labels/attacks", label: "Battle day", value: show(live.length) },
            { icon: "clock", label: "Preparation", value: show(clans.filter((c) => c.status === "preparation").length) },
            { icon: "labels/friendly-wars", label: "Attacks left", value: show(live.reduce((n, w) => n + attacksLeft(w), 0)) },
        ];
    });
</script>

<Seo
    title={clan ? `${clan.name} CWL` : "CWL Monitor"}
    description="Every JPA clan's league war as it happens: who they're up against, the score, attacks left, each day's result and where they stand in the group."
    buttons={[{ label: "Watch CWL", url: `${page.url.origin}/cwl`, emoji: "🏆" }]}
/>

{#snippet message(title: string, text: string, retry?: () => void)}
    <div class="flex flex-col items-center gap-3 py-14 text-center">
        <Icon name="labels/clan-war-league" class="size-14 opacity-60 grayscale" />
        <p class="font-coc text-xl font-bold text-white text-outline">{title}</p>
        <p class="font-coc text-sm text-parchment/70">{text}</p>
        {#if retry}<CocBtn variant="orange" size="sm" onclick={retry}>Try again</CocBtn>{/if}
    </div>
{/snippet}

{#snippet bones(count: number, height: string)}
    {#each { length: count }, i (i)}<div class={cn("animate-pulse rounded-xl coc-slot", height)}></div>{/each}
{/snippet}

<div class="-mx-2 p-0! md:-mx-4 lg:-mx-8">
    <CocBand
        ribbon="Clan War Leagues"
        title="JPA CWL"
        description="Every league war across our CWL clans as it happens. The score, who's still to attack, each day's result and the place in the group."
        {stats}
    />

    <section id="monitor" class="mx-auto flex max-w-7xl scroll-mt-16 flex-col gap-10 px-4 pt-14 pb-24 md:px-6 md:pt-16 lg:px-8">
        {#if picking}
            <CocPanel label={monitor?.season ?? "This month"}>
                {#if !monitor}
                    {#if failed}
                        {@render message("Couldn't load CWL", "Give it a moment and try again.", load)}
                    {:else}
                        <div class="grid gap-5 lg:grid-cols-2" aria-busy="true" aria-label="Loading clans">
                            {#each { length: 6 }, i (i)}
                                <div class="flex flex-col gap-3 rounded-2xl p-4 coc-plank">
                                    <div class="h-5 w-32 animate-pulse rounded bg-black/20"></div>
                                    <div class="grid h-26 grid-cols-[1fr_4rem_1fr] items-center gap-3">
                                        <div class="h-full animate-pulse rounded-xl bg-black/25"></div>
                                        <div class="h-10 animate-pulse rounded bg-black/20"></div>
                                        <div class="h-full animate-pulse rounded-xl bg-black/25"></div>
                                    </div>
                                    <div class="h-8 animate-pulse rounded-lg bg-black/25"></div>
                                    <div class="h-6 w-40 animate-pulse rounded bg-black/20"></div>
                                </div>
                            {/each}
                        </div>
                    {/if}
                {:else if !clans.length}
                    {@render message("No CWL clans yet", "They show up here once members are placed for the next CWL.")}
                {:else}
                    {#if statuses.length > 1}
                        <div class="mb-5 w-fit max-w-full [scrollbar-width:none] overflow-x-auto rounded-xl">
                            <CocTabs label="Show" options={tabs} bind:value={() => active, (value) => (filter = value)} class="w-max" />
                        </div>
                    {/if}
                    <ul class="grid gap-5 lg:grid-cols-2">
                        {#each shown as c (c.tag)}<li class="min-w-0"><CwlCard clan={c} {now} /></li>{/each}
                    </ul>
                {/if}
            </CocPanel>
        {:else}
            <div class="flex flex-wrap items-center justify-between gap-3">
                <div class="flex min-w-0 items-center gap-3">
                    <CocBtn variant="orange" size="sm" class="shrink-0" href="/cwl#monitor"><TablerArrowLeft />All clans</CocBtn>
                    {#if clan}
                        <ClanBadge src={clan.badge} class="hidden size-12 sm:block" />
                        <h2 class="truncate font-coc text-xl font-black text-white text-outline md:text-2xl">{clan.name}</h2>
                    {/if}
                </div>
                {#if monitor}
                    <span class="flex items-center gap-2 font-coc text-xs text-parchment/70">
                        <span class={cn("size-2 rounded-full", failed ? "bg-[#c22a1a]" : "bg-[#7fc427]")}></span>
                        {failed ? "Live updates offline" : `Live · checked ${formatAgo(monitor.checkedAt, now)}`}
                    </span>
                {/if}
            </div>

            {#if failed && !monitor}
                <CocPanel label="War days">{@render message("Couldn't load CWL", "Give it a moment and try again.", load)}</CocPanel>
            {:else if !clan}
                <div class="flex flex-col gap-3" aria-busy="true" aria-label="Loading the clan">{@render bones(3, "h-28")}</div>
            {:else if !clan.days.length}
                <CocPanel label="War days">{@render message(STATUS[clan.status].label, NO_WAR[clan.status] ?? "")}</CocPanel>
            {:else}
                <div class="grid grid-cols-1 items-start gap-10 lg:grid-cols-[minmax(0,1fr)_340px] lg:gap-6">
                    <div class="flex min-w-0 flex-col gap-10">
                        <CocPanel label="War days">
                            <div class="flex flex-col gap-4">
                                <DayStrip days={clan.days} selected={day ?? undefined} onselect={(d) => (pickedDay = d === clan.day ? null : d)} />
                                <CwlStatusLine {clan} {war} {now} {day} />
                                {#if war}<CwlScore {war} {clan} />{:else}<p class="font-coc text-sm text-parchment/80">{NO_WAR[clan.status]}</p>{/if}
                            </div>
                        </CocPanel>
                        {#if war}
                            <CocPanel label={hasStarted(war) ? "Attacks" : "Line-up"}>
                                {#if lineup.length}
                                    <CwlLineup {lineup} state={war.state} />
                                {:else}
                                    <div class="grid gap-1.5 md:grid-cols-2" aria-busy="true" aria-label="Loading the line-up">
                                        {@render bones(war.size, "h-11")}
                                    </div>
                                {/if}
                            </CocPanel>
                        {/if}
                    </div>
                    <CocPanel label={clan.league} class="lg:sticky lg:top-28">
                        {#if detail}
                            <CwlGroup standings={detail.standings} tag={clan.tag} />
                        {:else}
                            <div class="flex flex-col gap-1.5" aria-busy="true" aria-label="Loading the group">{@render bones(8, "h-11")}</div>
                        {/if}
                        <CocBtn variant="green" size="sm" class="mt-4 w-full" href={inGameHref(clan.tag)} target="_blank">Open in game</CocBtn>
                    </CocPanel>
                </div>
            {/if}
        {/if}
    </section>
</div>
