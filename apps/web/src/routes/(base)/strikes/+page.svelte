<script lang="ts">
    import ClanBadge from "#lib/components/coc/strikes/ClanBadge.svelte";
    import ClanPick from "#lib/components/coc/strikes/ClanPick.svelte";
    import LinkedMember from "#lib/components/coc/strikes/LinkedMember.svelte";
    import StrikeRow from "#lib/components/coc/strikes/StrikeRow.svelte";
    import {
        atLimit,
        points,
        relief,
        rulesByPoints,
        strikeCount,
        topReasons,
        type StrikeClan,
        type Strikes,
    } from "#lib/components/coc/strikes/strikes.js";
    import { formatShortDate, slugToTag, tagToSlug } from "#lib/components/coc/war-log/warLog.js";
    import CocBand from "#lib/components/ui/coc/CocBand.svelte";
    import CocBtn from "#lib/components/ui/coc/CocBtn.svelte";
    import CocCard from "#lib/components/ui/coc/CocCard.svelte";
    import CocInput from "#lib/components/ui/coc/CocInput.svelte";
    import CocMeter from "#lib/components/ui/coc/CocMeter.svelte";
    import CocPanel from "#lib/components/ui/coc/CocPanel.svelte";
    import CocTabs from "#lib/components/ui/coc/CocTabs.svelte";
    import Icon from "#lib/components/ui/Icon.svelte";
    import Markdown from "#lib/components/ui/Markdown.svelte";
    import Seo from "#lib/components/ui/Seo.svelte";
    import TownHall from "#lib/components/ui/TownHall.svelte";
    import { LINKS } from "#lib/utils/links.js";
    import { browser } from "$app/env";
    import { page } from "$app/state";
    import { getClanStrikes, getStrikeClans } from "@repo/clashofclans-client";
    import { onMount } from "svelte";
    import SimpleIconsDiscord from "~icons/simple-icons/discord";
    import TablerArrowLeft from "~icons/tabler/arrow-left";
    import TablerSearch from "~icons/tabler/search";

    let clans = $state.raw<StrikeClan[] | null>(null);
    let strikes = $state.raw<Strikes | null>(null);
    let failed = $state(false);
    let attempt = $state(0);
    let filter = $state<"all" | "limit">("all");
    let search = $state("");

    // Search params can't be read while prerendering.
    const wanted = $derived(browser ? page.url.searchParams.get("clan") : null);
    const clan = $derived(clans?.find((c) => wanted && c.tag === slugToTag(wanted)) ?? null);
    const tag = $derived(clan?.tag ?? null);
    const picking = $derived(!wanted || (!!clans && !clan));

    async function loadClans() {
        failed = false;
        const res = await getStrikeClans({}).catch(() => null);
        if (res?.data) clans = res.data.data.clans;
        else failed = true;
    }
    onMount(loadClans);

    $effect(() => {
        void attempt;
        strikes = null;
        failed = false;
        if (!tag) return;
        filter = "all";
        search = "";
        let stale = false;
        getClanStrikes({ path: { tag } })
            .catch(() => null)
            .then((res) => {
                if (stale) return;
                if (res?.data) strikes = res.data.data.strikes;
                else failed = true;
            });
        return () => (stale = true);
    });

    const players = $derived(strikes?.players ?? []);
    const kickAt = $derived(strikes?.kickAt ?? 0);
    const limitCount = $derived(players.filter((p) => atLimit(p, kickAt)).length);
    const shown = $derived.by(() => {
        const q = search.trim().toLowerCase();
        return players.filter(
            (p) => (filter === "all" || atLimit(p, kickAt)) && [p.name, p.member?.name].some((name) => name?.toLowerCase().includes(q)),
        );
    });
    const reasons = $derived(topReasons(players, 5));

    const sum = (key: "withStrikes" | "atLimit") => (clans ? String(clans.reduce((n, c) => n + c[key], 0)) : "–");
    const familyStats = $derived([
        { icon: "labels/international", label: "Clans", value: clans ? String(clans.length) : "–" },
        { icon: "labels/clan-war-league", label: "With strikes", value: sum("withStrikes") },
        { icon: "labels/attacks", label: "At kick limit", value: sum("atLimit") },
        { icon: "trophy", label: "Clean clans", value: clans ? String(clans.filter((c) => !c.withStrikes).length) : "–" },
    ]);
    const clanStats = $derived([
        { icon: "labels/clan-war-league", label: "With strikes", value: strikes ? String(players.length) : "–" },
        { icon: "labels/attacks", label: "At kick limit", value: strikes ? String(limitCount) : "–" },
        { icon: "trophy", label: "Highest", value: strikes ? points(players[0]?.total ?? 0) : "–" },
        { icon: "clock", label: "Last update", value: strikes?.updatedAt ? formatShortDate(strikes.updatedAt) : "–" },
    ]);
</script>

<Seo
    title="Strike Log"
    description="Who has strikes in each JPA clan, what they were for and how close they are to the kick limit."
    buttons={[{ label: "See the strike log", url: `${page.url.origin}/strikes`, emoji: "🚨" }]}
/>

{#snippet message(title: string, text: string, retry?: () => void)}
    <div class="flex flex-col items-center gap-3 py-14 text-center">
        <Icon name="labels/attacks" class="size-14 opacity-60 grayscale" />
        <p class="font-coc text-xl font-bold text-white text-outline">{title}</p>
        <p class="font-coc text-sm text-parchment/70">{text}</p>
        {#if retry}<CocBtn variant="orange" size="sm" onclick={retry}>Try again</CocBtn>{/if}
    </div>
{/snippet}

{#snippet heading(text: string)}
    <h2 class="font-coc text-xs font-bold tracking-[0.2em] text-parchment/70 uppercase">{text}</h2>
{/snippet}

<div class="-mx-2 p-0! md:-mx-4 lg:-mx-8">
    <CocBand
        ribbon="Strike log"
        title="JPA Strikes"
        description="Break a clan rule and you pick up a strike. See who has them, what they were for and how close they are to being kicked."
        stats={picking ? familyStats : clanStats}
    />

    <section id="log" class="mx-auto flex max-w-7xl scroll-mt-16 flex-col gap-10 px-4 pt-14 pb-24 md:px-6 md:pt-16 lg:px-8">
        <div class="grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,1fr)_300px]">
            {#if picking}
                <CocPanel label="Pick a clan">
                    {#if failed}
                        {@render message("Couldn't load the clans", "Give it a moment and try again.", loadClans)}
                    {:else if clans && !clans.length}
                        {@render message("No clans yet", "Our clans show up here once they are added.")}
                    {:else}
                        <ul class="grid gap-3 md:grid-cols-2" aria-busy={!clans} aria-label="Clans">
                            {#each clans ?? [] as c (c.tag)}
                                <li class="min-w-0"><ClanPick clan={c} href="/strikes?clan={tagToSlug(c.tag)}#log" /></li>
                            {:else}
                                {#each Array(10) as _, i (i)}
                                    <li class="flex items-center gap-3 rounded-2xl p-3 coc-plank">
                                        <span class="size-14 shrink-0 animate-pulse rounded-2xl bg-black/25"></span>
                                        <span class="flex flex-col gap-1.5">
                                            <span class="h-5.5 w-32 animate-pulse rounded bg-black/25"></span>
                                            <span class="h-6 w-24 animate-pulse rounded-lg bg-black/20"></span>
                                        </span>
                                    </li>
                                {/each}
                            {/each}
                        </ul>
                    {/if}
                </CocPanel>
            {:else}
                <div class="flex min-w-0 flex-col gap-10">
                    <div class="flex min-w-0 items-center gap-3">
                        <CocBtn variant="orange" size="sm" class="shrink-0" href="/strikes#log"><TablerArrowLeft />All clans</CocBtn>
                        {#if clan}
                            <ClanBadge src={clan.badge} class="size-12" />
                            <h2 class="truncate font-coc text-xl font-black text-white text-outline md:text-2xl">{clan.name ?? clan.code}</h2>
                        {/if}
                    </div>
                    <CocPanel label="Strikes">
                        {#if failed}
                            {@render message("Couldn't load the strikes", "Give it a moment and try again.", () => (clans ? attempt++ : loadClans()))}
                        {:else if !strikes}
                            <ul class="flex flex-col gap-2" aria-busy="true" aria-label="Loading strikes">
                                {#each Array(8) as _, i (i)}
                                    <li class="flex items-center gap-3 rounded-2xl p-3 coc-plank">
                                        <span class="size-10 shrink-0 animate-pulse rounded-full bg-black/25"></span>
                                        <span class="flex flex-1 flex-col gap-1.5 md:flex-row md:items-center md:gap-3">
                                            <span class="flex h-10 flex-col justify-center gap-1.5 md:flex-1">
                                                <span class="h-4 w-32 animate-pulse rounded bg-black/25"></span>
                                                <span class="h-3 w-48 max-w-full animate-pulse rounded bg-black/20"></span>
                                            </span>
                                            <span class="h-6 w-full animate-pulse rounded-lg bg-black/25 md:h-7 md:w-44"></span>
                                        </span>
                                    </li>
                                {/each}
                            </ul>
                        {:else if !players.length}
                            {@render message("Clean sheet", "Nobody in this clan has a strike right now.")}
                        {:else}
                            <div class="mb-4 flex flex-col gap-2 md:flex-row md:items-center">
                                {#if limitCount}
                                    <CocTabs
                                        label="Show"
                                        options={[
                                            { key: "all", label: `Everyone · ${players.length}` },
                                            { key: "limit", label: `Kick limit · ${limitCount}` },
                                        ]}
                                        bind:value={filter}
                                        class="w-full md:w-fit"
                                    />
                                {/if}
                                <CocInput
                                    type="search"
                                    label="Search members"
                                    placeholder="Search members"
                                    bind:value={search}
                                    class="min-w-0 md:flex-1"
                                >
                                    {#snippet icon()}<TablerSearch class="size-4" />{/snippet}
                                </CocInput>
                            </div>
                            <ul class="flex flex-col gap-2">
                                {#each shown as player (player)}
                                    <StrikeRow {player} {kickAt} />
                                {:else}
                                    <li class="rounded-xl p-6 text-center font-coc text-sm text-parchment/70 coc-slot">
                                        No members match that search.
                                    </li>
                                {/each}
                            </ul>
                        {/if}
                    </CocPanel>

                    {#if strikes?.notice}
                        {const notice = $derived(strikes.notice)}
                        <CocPanel label="Behind this season">
                            <ul class="grid gap-2 md:grid-cols-2">
                                {#each notice.items as item, i (i)}
                                    <li class="flex min-w-0 items-center gap-3 rounded-xl p-3 font-coc coc-plank" data-avatar-host>
                                        <TownHall level={item.townHall} class="size-10" />
                                        <span class="flex min-w-0 flex-1 flex-col gap-1.5">
                                            <span class="flex items-center justify-between gap-2">
                                                <span class="truncate font-bold text-white text-outline">{item.name}</span>
                                                {#if item.member}<LinkedMember member={item.member} class="max-w-1/2 shrink-0" />{/if}
                                            </span>
                                            <span class="text-xs text-parchment/70">
                                                {item.kind === "donations" ? "Donated + received" : "Attacks won"}
                                            </span>
                                            <CocMeter
                                                value={item.value}
                                                max={item.target}
                                                text="{item.value.toLocaleString()} / {item.target.toLocaleString()}"
                                                label="{item.name}'s progress"
                                                tone="orange"
                                                class="h-6 w-full"
                                            />
                                        </span>
                                    </li>
                                {/each}
                            </ul>
                            <div class="mt-4 flex flex-col items-center gap-1 text-center font-coc text-sm text-parchment/80">
                                {#if notice.note}
                                    <Markdown text={notice.note} class="text-parchment/80 [&_:is(ul,ol)]:text-left [&_strong]:text-white" />
                                {:else}
                                    <p>No strikes for these yet. Catch up before the season ends to keep it that way.</p>
                                {/if}
                                <p class="text-xs text-parchment/60">
                                    Posted {formatShortDate(notice.at)}, season ends {formatShortDate(notice.endsAt)}
                                </p>
                            </div>
                        </CocPanel>
                    {/if}

                    {#if strikes?.rules.length}
                        <CocPanel label="What costs a strike">
                            <div class="grid gap-3 md:grid-cols-2">
                                {#each rulesByPoints(strikes.rules) as [cost, labels] (cost)}
                                    <section class="flex flex-col gap-2 rounded-xl p-4 font-coc coc-slot">
                                        <h3 class={["font-bold text-outline", cost > 0 ? "text-[#ff8a75]" : "text-[#b9f07a]"]}>
                                            {cost > 0 ? strikeCount(cost) : `Takes ${strikeCount(-cost)} off`}
                                        </h3>
                                        <ul class="flex list-disc flex-col gap-1 pl-4 text-sm text-parchment/90">
                                            {#each labels as label, i (i)}<li>{label}</li>{/each}
                                        </ul>
                                    </section>
                                {/each}
                            </div>
                        </CocPanel>
                    {/if}
                </div>
            {/if}

            <aside class="flex flex-col gap-4 lg:sticky lg:top-28">
                <CocCard contentClass="flex flex-col gap-3 p-5">
                    {@render heading("How strikes work")}
                    <p class="font-coc text-sm text-parchment/80">
                        {#if strikes}Reach <b class="text-white">{strikeCount(kickAt)}</b> and you can be kicked from the clan.{:else}Reach the limit
                            and you can be kicked from the clan.{/if}
                    </p>
                    {#each strikes ? relief(strikes) : [] as line (line)}<p class="font-coc text-sm text-parchment/80">{line}</p>{/each}
                    <CocBtn variant="orange" size="sm" class="w-full" href="/rules">Read the rules</CocBtn>
                </CocCard>

                {#if reasons.length}
                    <CocCard contentClass="flex flex-col gap-3 p-5">
                        {@render heading("Most broken rules")}
                        <ol class="flex flex-col gap-2 font-coc text-sm text-parchment/80">
                            {#each reasons as [reason, count] (reason)}
                                <li class="flex items-start justify-between gap-3">
                                    <span class="min-w-0">{reason}</span>
                                    <b class="shrink-0 text-white tabular-nums">{count}×</b>
                                </li>
                            {/each}
                        </ol>
                    </CocCard>
                {/if}

                <CocCard contentClass="flex flex-col gap-3 p-5">
                    {@render heading("Something wrong?")}
                    <p class="font-coc text-sm text-parchment/80">If a strike looks like a mistake, tell your clan's leaders on Discord.</p>
                    <CocBtn variant="blurple" size="sm" class="w-full" href={LINKS.discord} target="_blank">
                        <SimpleIconsDiscord />
                        <span>Open Discord</span>
                    </CocBtn>
                </CocCard>
            </aside>
        </div>
    </section>
</div>
