<script lang="ts">
    import { authClient } from "#lib/auth.js";
    import ClanBadge from "#lib/components/ClanBadge.svelte";
    import Avatar from "#lib/components/ui/Avatar.svelte";
    import Badge from "#lib/components/ui/Badge.svelte";
    import Button from "#lib/components/ui/Button.svelte";
    import EmptyState from "#lib/components/ui/EmptyState.svelte";
    import Icon from "#lib/components/ui/Icon.svelte";
    import PageHeader from "#lib/components/ui/PageHeader.svelte";
    import Panel from "#lib/components/ui/Panel.svelte";
    import Select, { type Option } from "#lib/components/ui/Select.svelte";
    import Seo from "#lib/components/ui/Seo.svelte";
    import { townHallUrl } from "#lib/components/ui/TownHall.svelte";
    import { VARIANT_TEXT, actionConfig, actorOf, createResolver, describeText, type AuditEntry, type AuditResolver } from "#lib/config/auditLog.js";
    import type { Role } from "#lib/config/roles.js";
    import { cn, formatDateTime, formatRelativeTime } from "#lib/utils.js";
    import { cwlWarSize } from "#lib/utils/game.js";
    import {
        getAnalyticsAdminActivity,
        getAnalyticsAuditTrend,
        getAnalyticsCwlSeasonOverview,
        getAnalyticsCwlSeasons,
        getAnalyticsOverview,
        getAnalyticsUserJoins,
        getAuditLog,
        getCommunityStorage,
        type GetAnalyticsAdminActivityResponse,
        type GetAnalyticsCwlSeasonOverviewResponse,
        type GetAnalyticsOverviewResponse,
        type GetCommunityStorageResponse,
    } from "@repo/clashofclans-client";
    import { curveMonotoneX } from "d3-shape";
    import { AreaChart, BarChart } from "layerchart";
    import { onMount } from "svelte";
    import SolarArrowRightUp from "~icons/solar/arrow-right-up-linear";
    import SolarCupStar from "~icons/solar/cup-star-bold-duotone";
    import SolarGallery from "~icons/solar/gallery-bold-duotone";
    import SolarHistory from "~icons/solar/history-bold-duotone";
    import SolarHourglass from "~icons/solar/hourglass-bold-duotone";
    import SolarLockKeyhole from "~icons/solar/lock-keyhole-bold-duotone";
    import SolarLockKeyholeUnlocked from "~icons/solar/lock-keyhole-unlocked-bold-duotone";
    import SolarUsersGroupTwoRounded from "~icons/solar/users-group-two-rounded-bold-duotone";
    import SolarWrench from "~icons/solar/wrench-bold-duotone";
    import type { PageProps } from "./$types";

    type Overview = GetAnalyticsOverviewResponse["data"];
    type CwlSeason = GetAnalyticsCwlSeasonOverviewResponse["data"];
    type Actor = GetAnalyticsAdminActivityResponse["data"]["data"][number];
    type DailyPoint = { date: Date; count: number };

    let { data }: PageProps = $props();
    const session = authClient.useSession();

    const JOIN_DAYS = 30;
    const AUDIT_DAYS = 14;
    const ACTIVITY_DAYS = 30;

    let storage = $state<GetCommunityStorageResponse["data"] | null>();
    function formatBytes(bytes: number) {
        const units = ["B", "KB", "MB", "GB", "TB"];
        const index = Math.min(units.length - 1, Math.floor(Math.log10(Math.max(bytes, 1)) / 3));
        return `${(bytes / 1000 ** index).toLocaleString("en-US", { maximumFractionDigits: 2 })} ${units[index]}`;
    }
    let overview = $state<Overview | null>(null);
    let currentSeason = $state<CwlSeason | null>(null);
    let season = $state<CwlSeason | null>(null);
    let seasonOptions = $state<Option[]>([]);
    let seasonValue = $state("");
    let seasonLoading = $state(false);
    let joins = $state<DailyPoint[] | null>(null);
    let auditTrend = $state<DailyPoint[] | null>(null);
    let actors = $state<Actor[] | null>(null);
    let recent = $state<AuditEntry[] | null>(null);
    let recentResolver = $state<AuditResolver | null>(null);
    const AREA_SKELETON_SHAPE =
        "polygon(0 72%, 8% 60%, 17% 66%, 26% 48%, 35% 55%, 45% 38%, 55% 46%, 64% 30%, 74% 42%, 84% 26%, 92% 34%, 100% 22%, 100% 100%, 0 100%)";
    let loaded = $state(false);

    const canSeeAudit = $derived(!!data.permissions?.manage);
    const daily = (points: { date: string; count: number }[]) => points.map((p) => ({ date: new Date(p.date), count: p.count }));
    const shortDate = (d: Date) => d.toLocaleDateString("en-US", { month: "short", day: "numeric" });
    const fmt = (n: number | null | undefined) => (n == null ? "–" : n.toLocaleString("en-US"));
    const sum = (points: DailyPoint[] | null) => points?.reduce((t, p) => t + p.count, 0) ?? null;

    onMount(async () => {
        try {
            const response = await getCommunityStorage();
            storage = response.data?.data ?? null;
        } catch {
            storage = null;
        }
    });

    onMount(async () => {
        const [o, s, list, j, a, act, log] = await Promise.allSettled([
            getAnalyticsOverview({}),
            getAnalyticsCwlSeasonOverview({}),
            getAnalyticsCwlSeasons({}),
            getAnalyticsUserJoins({ query: { days: JOIN_DAYS } }),
            getAnalyticsAuditTrend({ query: { days: AUDIT_DAYS } }),
            getAnalyticsAdminActivity({ query: { limit: 8, days: ACTIVITY_DAYS } }),
            canSeeAudit ? getAuditLog({ query: { limit: 6 } }) : Promise.reject(),
        ]);
        if (o.status === "fulfilled" && o.value.data) overview = o.value.data.data;
        if (s.status === "fulfilled" && s.value.data) {
            currentSeason = season = s.value.data.data;
            if (s.value.data.data.seasonId != null) seasonValue = String(s.value.data.data.seasonId);
        }
        if (list.status === "fulfilled" && list.value.data)
            seasonOptions = list.value.data.data.seasons.map((x) => ({ label: x.name, value: String(x.id) }));
        if (j.status === "fulfilled" && j.value.data) joins = daily(j.value.data.data.data);
        if (a.status === "fulfilled" && a.value.data) auditTrend = daily(a.value.data.data.data);
        if (act.status === "fulfilled" && act.value.data) actors = act.value.data.data.data;
        if (log.status === "fulfilled" && log.value.data) {
            recent = log.value.data.data.entries;
            recentResolver = createResolver(log.value.data.data.lookup);
        }
        loaded = true;
    });

    async function loadSeason(value: string) {
        if (!value) return;
        seasonLoading = true;
        try {
            const resp = await getAnalyticsCwlSeasonOverview({ query: { seasonId: Number(value) } });
            if (resp.data) season = resp.data.data;
        } catch {
        } finally {
            seasonLoading = false;
        }
    }

    const unassigned = $derived(currentSeason ? currentSeason.applications - currentSeason.assigned : null);
    const seasonUnassigned = $derived(season ? season.applications - season.assigned : 0);
    const placedClans = $derived(season?.byClan.filter((c) => c.count > 0) ?? []);
    const emptyClans = $derived((season?.byClan.length ?? 0) - placedClans.length);
    const PLACEMENT_ROW = "grid h-6 grid-cols-[1.5rem_minmax(0,8rem)_1fr_3rem] items-center gap-x-2.5";
    const MIN_TOWN_HALLS = 7;
    const townHalls = $derived.by(() => {
        const counts = new Map(season?.byTownHall.map((t) => [t.townHall, t.count]));
        const levels = [...counts.keys()].filter((level) => level > 0);
        const out = counts.has(0) ? [{ th: "N/A", count: counts.get(0)! }] : [];
        if (!levels.length) return out;
        const top = Math.max(...levels);
        const bottom = Math.max(1, Math.min(...levels, top - MIN_TOWN_HALLS + 1));
        for (let level = bottom; level <= top; level++) out.push({ th: `TH${level}`, count: counts.get(level) ?? 0 });
        return out;
    });
    function countAxis(points: { count: number }[]) {
        const max = Math.max(4, ...points.map((p) => p.count));
        const scale = 10 ** Math.floor(Math.log10(max / 5));
        const step = [1, 2, 5, 10].map((n) => n * scale).find((n) => max / n <= 5)!;
        const top = Math.ceil(max / step) * step;
        return { yDomain: [0, top] as [number, number], ticks: Array.from({ length: Math.round(top / step) + 1 }, (_, i) => i * step) };
    }
    const noSeason = $derived(currentSeason?.seasonId === null);
    const noSignUps = $derived(currentSeason?.applications === 0);
    const cwlNote = $derived(noSeason ? "no season set" : "no sign-ups yet");
    const auditTicks = $derived(auditTrend?.filter((_, i) => (auditTrend!.length - 1 - i) % 3 === 0).map((p) => p.date) ?? []);
    const actorMax = $derived(Math.max(1, ...(actors?.map((a) => a.count) ?? [])));
    const participation = $derived(
        currentSeason && overview?.users.total ? Math.round((currentSeason.applicants / overview.users.total) * 100) : null,
    );

    const oldestWait = $derived.by(() => {
        const since = overview?.oldestJoinApplicationAt;
        const days = since ? Math.floor((Date.now() - new Date(since).getTime()) / 86_400_000) : 0;
        return days ? `oldest waits ${days} ${days === 1 ? "day" : "days"}` : "all from the last day";
    });

    type Stat = {
        label: string;
        icon: string;
        href: string;
        value: number | null | undefined;
        of?: number;
        valueClass?: string;
        meter?: { value: number; max: number; color: string };
        spark?: DailyPoint[] | null;
        note: string;
        noteStrong?: string;
        noteClass?: string;
    };
    const stats = $derived<Stat[]>([
        {
            label: "Applications",
            icon: "labels/friendly",
            href: "/admin/join-applications",
            value: overview?.pendingJoinApplications,
            valueClass: overview?.pendingJoinApplications ? "text-amber-400" : undefined,
            note: !overview ? "" : overview.pendingJoinApplications ? oldestWait : "nothing pending",
        },
        {
            label: "CWL placed",
            icon: "labels/clan-war-league",
            href: "/admin/cwl-applications",
            value: noSeason ? null : currentSeason?.assigned,
            of: noSignUps ? undefined : currentSeason?.applications,
            meter:
                currentSeason && !noSignUps
                    ? { value: currentSeason.assigned, max: currentSeason.applications, color: unassigned ? "bg-amber-400" : "bg-emerald-500" }
                    : undefined,
            noteStrong: unassigned ? fmt(unassigned) : undefined,
            noteClass: "text-amber-400",
            note: !currentSeason ? "" : noSignUps ? cwlNote : unassigned ? " still unassigned" : "everyone placed",
        },
        {
            label: "CWL applicants",
            icon: "labels/competitive",
            href: "/admin/cwl-applications",
            value: noSeason ? null : currentSeason?.applicants,
            meter:
                currentSeason && overview && !noSignUps
                    ? { value: currentSeason.applicants, max: overview.users.total, color: "bg-sky-500" }
                    : undefined,
            noteStrong: participation != null && !noSignUps ? `${participation}%` : undefined,
            noteClass: "text-taupe-300",
            note: noSignUps ? cwlNote : participation != null ? " of users applied" : "",
        },
        {
            label: "Bonuses",
            icon: "star",
            href: "/admin/bonus",
            value: noSeason ? null : currentSeason?.bonuses,
            note: noSeason ? cwlNote : (currentSeason?.seasonName ?? ""),
        },
        {
            label: "Users",
            icon: "labels/talkative",
            href: "/admin/users",
            value: overview?.users.total,
            spark: joins,
            noteStrong: overview ? `+${fmt(overview.users.newLast30d)}` : undefined,
            noteClass: "text-emerald-400",
            note: overview ? ` in ${JOIN_DAYS} days` : "",
        },
        {
            label: "CoC accounts",
            icon: townHallUrl(18),
            href: "/admin/coc-accounts",
            value: overview?.cocAccounts.total,
            noteStrong: overview ? fmt(overview.cocAccounts.external) : undefined,
            noteClass: "text-taupe-300",
            note: overview ? " external" : "",
        },
    ]);
</script>

<Seo title="Admin Panel" description="Admin control panel" />

{#snippet bar(value: number, max: number, color: string)}
    <div class="h-1.5 w-full overflow-hidden rounded-full bg-taupe-800">
        <div class={cn("h-full rounded-full", color)} style:width="{(value / max) * 100}%"></div>
    </div>
{/snippet}

{#snippet sparkline(points: DailyPoint[])}
    {const max = $derived(Math.max(1, ...points.map((p) => p.count)))}
    {const step = $derived(96 / Math.max(1, points.length - 1))}
    {const line = $derived(points.map((p, i) => `${(i * step).toFixed(1)},${(30 - (p.count / max) * 28).toFixed(1)}`).join(" "))}
    <svg viewBox="0 0 96 32" preserveAspectRatio="none" class="h-8 max-w-24 min-w-0 flex-1 overflow-visible" aria-hidden="true">
        <polygon points="0,32 {line} 96,32" class="fill-emerald-400/15" />
        <polyline
            points={line}
            fill="none"
            class="stroke-emerald-400"
            stroke-width="1.5"
            stroke-linejoin="round"
            vector-effect="non-scaling-stroke"
        />
    </svg>
{/snippet}

{#snippet link(href: string, label: string)}
    <a
        {href}
        class="flex items-center gap-1 rounded-lg text-xs font-medium text-taupe-400 transition-colors outline-none hover:text-taupe-100 focus-visible:ring-2 focus-visible:ring-taupe-400/70"
    >
        {label}
        <SolarArrowRightUp class="size-3.5" />
    </a>
{/snippet}

{#snippet chartSkeleton(bars: number)}
    <div class="flex h-full min-h-48 items-end gap-1.5 pt-4" aria-hidden="true">
        {#each { length: bars }, i (i)}
            <div class="flex-1 skeleton rounded-b-none" style:height="{30 + ((i * 37) % 60)}%"></div>
        {/each}
    </div>
{/snippet}

{#snippet areaSkeleton()}
    <div class="flex h-full min-h-48 pt-4" aria-hidden="true">
        <div class="flex-1 skeleton rounded-none" style:clip-path={AREA_SKELETON_SHAPE}></div>
    </div>
{/snippet}

{#snippet actorsSkeleton()}
    <ol class="flex flex-col gap-3" aria-hidden="true">
        {#each { length: 8 }, i (i)}
            <li class="flex items-center gap-3">
                <span class="flex w-4 shrink-0 justify-end"><span class="h-3 w-2 skeleton"></span></span>
                <div class="size-10 shrink-0 skeleton rounded-full"></div>
                <div class="flex min-w-0 flex-1 flex-col gap-1">
                    <div class="flex h-5 items-center justify-between gap-2">
                        <div class="h-3.5 skeleton" style:width="{40 + ((i * 23) % 35)}%"></div>
                        <div class="h-3.5 w-6 skeleton"></div>
                    </div>
                    <div class="h-1.5 skeleton rounded-full" style:width="{90 - i * 9}%"></div>
                    <div class="flex h-4 items-center"><div class="h-3 w-24 skeleton"></div></div>
                </div>
            </li>
        {/each}
    </ol>
{/snippet}

{#snippet recentSkeleton()}
    <ul class="flex flex-col gap-1" aria-hidden="true">
        {#each { length: 6 }, i (i)}
            <li class="flex items-start gap-2.5 py-1.5">
                <div class="mt-0.5 size-4 shrink-0 skeleton rounded"></div>
                <div class="flex min-w-0 flex-1 flex-col">
                    <div class="flex h-5 items-center"><div class="h-3.5 skeleton" style:width="{55 + ((i * 23) % 40)}%"></div></div>
                    <div class="flex h-4 items-center"><div class="h-3 w-2/5 skeleton"></div></div>
                </div>
            </li>
        {/each}
    </ul>
{/snippet}

{#snippet empty(text: string)}
    <p class="grid h-full min-h-24 place-items-center text-sm text-taupe-500">{text}</p>
{/snippet}

<div class="flex size-full flex-col gap-6">
    <PageHeader inline title="Admin panel">
        {#snippet subtitle()}
            Welcome back, <span class="text-taupe-200">{$session.data?.user?.name?.split(" ")[0] ?? ""}</span>.
        {/snippet}
        {#snippet actions()}
            {#if !loaded}
                <div class="h-7 w-34 skeleton rounded-xl"></div>
                <div class="h-7 w-24 skeleton rounded-xl"></div>
            {:else if overview}
                {#if overview.status.maintenance}
                    <Badge variant="red" size="button" icon={SolarWrench} content="Maintenance mode" />
                {/if}
                <Badge
                    variant={overview.status.applicationsEnabled ? "green" : "ghost"}
                    size="button"
                    icon={overview.status.applicationsEnabled ? SolarLockKeyholeUnlocked : SolarLockKeyhole}
                    content="Applications {overview.status.applicationsEnabled ? 'open' : 'closed'}"
                />
                <Badge
                    variant={overview.status.cwlEnabled ? "green" : "ghost"}
                    size="button"
                    icon={overview.status.cwlEnabled ? SolarLockKeyholeUnlocked : SolarLockKeyhole}
                    content="CWL {overview.status.cwlEnabled ? 'open' : 'closed'}"
                />
            {/if}
        {/snippet}
    </PageHeader>

    <div class="grid grid-cols-2 gap-3 md:grid-cols-3 lg:gap-4 2xl:grid-cols-6">
        {#each stats as stat (stat.label)}
            <a
                href={stat.href}
                class="tap flex min-w-0 flex-col gap-3 rounded-3xl bg-taupe-900 p-4 outline-none hover:bg-taupe-800 focus-visible:ring-2 focus-visible:ring-taupe-400/70 lg:p-5"
            >
                <span class="flex items-center justify-between gap-2">
                    <span class="truncate text-xs font-medium text-taupe-400">{stat.label}</span>
                    {#if stat.icon.startsWith("http")}
                        <img src={stat.icon} alt="" class="size-7 shrink-0 object-contain" />
                    {:else}
                        <Icon name={stat.icon} class="size-7 bg-contain bg-center" />
                    {/if}
                </span>
                <div class="flex items-end justify-between gap-3">
                    {#if !loaded}
                        <span class="flex h-8 items-center"><span class="block h-7 w-16 skeleton"></span></span>
                    {:else}
                        <span class={cn("text-3xl leading-none font-bold text-taupe-50 tabular-nums", stat.valueClass)}>
                            {fmt(stat.value)}{#if stat.of != null}<span class="text-base font-medium text-taupe-500"> / {fmt(stat.of)}</span>{/if}
                        </span>
                    {/if}
                    {#if stat.spark?.length}
                        {@render sparkline(stat.spark)}
                    {/if}
                </div>
                <div class="mt-auto flex flex-col gap-2">
                    {#if stat.meter}
                        {@render bar(stat.meter.value, Math.max(1, stat.meter.max), stat.meter.color)}
                    {/if}
                    {#if !loaded}
                        {#if "meter" in stat}
                            <span class="block h-1.5 skeleton rounded-full"></span>
                        {/if}
                        <span class="flex h-4 items-center"><span class="block h-3 w-24 skeleton"></span></span>
                    {:else}
                        <span class="truncate text-xs text-taupe-500">
                            {#if stat.noteStrong}<span class={cn("font-medium", stat.noteClass)}>{stat.noteStrong}</span>{/if}{stat.note || " "}
                        </span>
                    {/if}
                </div>
            </a>
        {/each}
    </div>

    <div class="grid gap-4 xl:grid-cols-3">
        <Panel
            title="CWL season"
            subtitle={season?.applications
                ? `${fmt(season.applications)} ${season.applications === 1 ? "account" : "accounts"} · ${fmt(season.applicants)} ${season.applicants === 1 ? "user" : "users"}`
                : null}
            subtitleLoading={!loaded}
            class="xl:col-span-2"
        >
            {#snippet actions()}
                {#if !loaded}
                    <div class="h-10 w-48 skeleton rounded-2xl"></div>
                {:else if seasonOptions.length}
                    <Select
                        class="w-48"
                        options={seasonOptions}
                        bind:value={seasonValue}
                        onValueChange={loadSeason}
                        placeholder="Season"
                        disabled={seasonLoading}
                    />
                {/if}
            {/snippet}
            {#if !loaded}
                <div class="grid flex-1 gap-6 md:grid-cols-2" aria-busy="true">
                    <div class="flex flex-col gap-3">
                        <div class="flex h-4 items-center"><div class="h-3 w-28 skeleton"></div></div>
                        <ul class="flex flex-col gap-2">
                            {#each { length: 12 }, i (i)}
                                <li class={PLACEMENT_ROW}>
                                    <div class="size-6 skeleton rounded-md"></div>
                                    <div class="h-3.5 skeleton" style:width="{60 + ((i * 17) % 35)}%"></div>
                                    <div class="h-1.5 skeleton rounded-full" style:width="{30 + ((i * 29) % 65)}%"></div>
                                    <div class="ml-auto h-3.5 w-10 skeleton"></div>
                                </li>
                            {/each}
                        </ul>
                    </div>
                    <div class="flex flex-col gap-3">
                        <div class="flex h-4 items-center"><div class="h-3 w-28 skeleton"></div></div>
                        <div class="max-h-96 min-h-56 flex-1">{@render chartSkeleton(8)}</div>
                    </div>
                </div>
            {:else if !season}
                {@render empty("Couldn't load the season")}
            {:else if season.seasonId === null}
                <EmptyState
                    class="max-h-96"
                    icon={SolarCupStar}
                    tone="amber"
                    title="No CWL season running"
                    text="Sign-ups, placements and town halls show up here once a season is set."
                >
                    {#if data.permissions?.sudo}<Button size="sm" href="/admin/settings">Set up a season</Button>{/if}
                </EmptyState>
            {:else if season.applications === 0}
                <EmptyState
                    class={cn("max-h-96", seasonLoading && "opacity-60")}
                    icon={SolarCupStar}
                    tone="amber"
                    title="No sign-ups for {season.seasonName}"
                    text={season.seasonId !== currentSeason?.seasonId
                        ? "Nobody signed up for this season."
                        : overview?.status.cwlEnabled
                          ? "CWL is open. Accounts show up here as members sign up."
                          : "CWL is closed, so members can't sign up right now."}
                >
                    {#if season.seasonId === currentSeason?.seasonId && !overview?.status.cwlEnabled && data.permissions?.sudo}
                        <Button size="sm" href="/admin/settings">Open sign-ups</Button>
                    {/if}
                </EmptyState>
            {:else}
                <div class={cn("grid flex-1 gap-6 md:grid-cols-2", seasonLoading && "opacity-60")}>
                    <div class="flex min-w-0 flex-col gap-3">
                        <h3 class="text-xs font-medium text-taupe-400">Placement by clan</h3>
                        {#if !placedClans.length}
                            <EmptyState
                                class="max-h-96"
                                compact
                                icon={SolarHourglass}
                                tone="amber"
                                title="{fmt(seasonUnassigned)} {seasonUnassigned === 1 ? 'account' : 'accounts'} waiting for a clan"
                                text={emptyClans
                                    ? `None of the ${fmt(emptyClans)} CWL clans have anyone placed yet.`
                                    : "Add a CWL clan to start placing them."}
                            >
                                <Button size="sm" href={emptyClans ? "/admin/cwl-applications" : "/admin/cwl-clans"}>
                                    {emptyClans ? "Place accounts" : "Add a clan"}
                                </Button>
                            </EmptyState>
                        {:else}
                            <ul class="flex flex-col gap-2 text-sm">
                                {#each placedClans as clan (clan.tag)}
                                    {const warSize = $derived(cwlWarSize(clan.count))}
                                    <li class={PLACEMENT_ROW} data-tip="{clan.name} · {clan.league}">
                                        <ClanBadge src={clan.badge} class="size-6" />
                                        <span class="truncate text-taupe-200">{clan.name}</span>
                                        {@render bar(clan.count, warSize, clan.count >= warSize ? "bg-emerald-500" : "bg-sky-500")}
                                        <span class="text-right font-medium text-taupe-100 tabular-nums">
                                            {clan.count} <span class="font-normal text-taupe-500">/ {warSize}</span>
                                        </span>
                                    </li>
                                {/each}
                                <li class={PLACEMENT_ROW}>
                                    <SolarHourglass class={cn("size-6", seasonUnassigned ? "text-amber-400" : "text-taupe-600")} />
                                    <span class="truncate text-taupe-400">Unassigned</span>
                                    {@render bar(seasonUnassigned, season.applications, "bg-amber-400")}
                                    <span class={cn("text-right font-medium tabular-nums", seasonUnassigned ? "text-amber-400" : "text-taupe-500")}>
                                        {seasonUnassigned}
                                    </span>
                                </li>
                            </ul>
                            {#if emptyClans}
                                <p class="text-xs text-taupe-500">{emptyClans} more {emptyClans === 1 ? "clan has" : "clans have"} nobody placed</p>
                            {/if}
                        {/if}
                    </div>
                    <div class="flex min-w-0 flex-col gap-3">
                        <h3 class="text-xs font-medium text-taupe-400">Town halls applied</h3>
                        {#if townHalls.length}
                            {const axis = $derived(countAxis(townHalls))}
                            <div class="max-h-96 min-h-56 flex-1">
                                <BarChart
                                    yDomain={axis.yDomain}
                                    data={townHalls}
                                    x="th"
                                    y="count"
                                    series={[{ key: "count", label: "Accounts", color: "var(--color-sky-500)" }]}
                                    props={{ bars: { radius: 3, rounded: "top" }, yAxis: { ticks: axis.ticks, format: "integer" } }}
                                />
                            </div>
                        {:else}
                            {@render empty("No applications")}
                        {/if}
                    </div>
                </div>
            {/if}
        </Panel>

        <Panel title="Admin activity" subtitle="Actions in the last {ACTIVITY_DAYS} days">
            {#snippet actions()}
                {#if canSeeAudit}
                    {@render link("/admin/audit-log", "Audit log")}
                {/if}
            {/snippet}
            {#if !loaded}
                {@render actorsSkeleton()}
            {:else if actors === null}
                {@render empty("")}
            {:else if actors.length === 0}
                <EmptyState compact icon={SolarHistory} title="Quiet so far" text="No admin actions in the last {ACTIVITY_DAYS} days." />
            {:else}
                <ol class="flex flex-col gap-3">
                    {#each actors as actor, i (actor.actorId)}
                        <li class="flex items-center gap-3" data-avatar-host>
                            <span class="w-4 shrink-0 text-right text-xs text-taupe-500 tabular-nums">{i + 1}</span>
                            <Avatar src={actor.image} discordId={actor.discordId} role={actor.role as Role | null} size="sm" />
                            <div class="flex min-w-0 flex-1 flex-col gap-1">
                                <div class="flex items-baseline justify-between gap-2 text-sm">
                                    <span class="truncate text-taupe-200">{actor.name}</span>
                                    <span class="font-medium text-taupe-100 tabular-nums">{actor.count}</span>
                                </div>
                                {@render bar(actor.count, actorMax, "bg-taupe-500")}
                                {#if actor.topActions[0]}
                                    <span class="truncate text-xs text-taupe-500">{actionConfig(actor.topActions[0].action).label}</span>
                                {/if}
                            </div>
                        </li>
                    {/each}
                </ol>
            {/if}
        </Panel>
    </div>

    <div class={cn("grid gap-4", recent || (!loaded && canSeeAudit) ? "xl:grid-cols-3" : "lg:grid-cols-2")}>
        <Panel title="New users" subtitle={joins ? `${fmt(sum(joins))} in the last ${JOIN_DAYS} days` : null} subtitleLoading={!loaded}>
            <div class="min-h-48 flex-1">
                {#if !loaded}
                    {@render areaSkeleton()}
                {:else if joins && !sum(joins)}
                    <EmptyState
                        compact
                        class="h-full"
                        icon={SolarUsersGroupTwoRounded}
                        title="No new users"
                        text="Nobody joined in the last {JOIN_DAYS} days."
                    />
                {:else if joins}
                    {const axis = $derived(countAxis(joins))}
                    <AreaChart
                        yDomain={axis.yDomain}
                        data={joins}
                        x="date"
                        y="count"
                        series={[{ key: "count", label: "Users", color: "var(--color-emerald-500)" }]}
                        props={{
                            area: { curve: curveMonotoneX, fillOpacity: 0.2, line: { curve: curveMonotoneX, strokeWidth: 2 } },
                            xAxis: { format: shortDate },
                            yAxis: { ticks: axis.ticks, format: "integer" },
                            tooltip: { header: { format: shortDate } },
                        }}
                    />
                {/if}
            </div>
        </Panel>

        <Panel
            title="Admin actions"
            subtitle={auditTrend ? `${fmt(sum(auditTrend))} in the last ${AUDIT_DAYS} days` : null}
            subtitleLoading={!loaded}
        >
            <div class="min-h-48 flex-1">
                {#if !loaded}
                    {@render chartSkeleton(14)}
                {:else if auditTrend && !sum(auditTrend)}
                    <EmptyState
                        compact
                        class="h-full"
                        icon={SolarHistory}
                        title="No admin actions"
                        text="Nothing was changed in the last {AUDIT_DAYS} days."
                    />
                {:else if auditTrend}
                    {const axis = $derived(countAxis(auditTrend))}
                    <BarChart
                        yDomain={axis.yDomain}
                        data={auditTrend}
                        x="date"
                        y="count"
                        series={[{ key: "count", label: "Actions", color: "var(--color-sky-500)" }]}
                        props={{
                            bars: { radius: 3, rounded: "top" },
                            xAxis: { format: shortDate, ticks: auditTicks },
                            yAxis: { ticks: axis.ticks, format: "integer" },
                            tooltip: { header: { format: shortDate } },
                        }}
                    />
                {/if}
            </div>
        </Panel>

        {#if !loaded && canSeeAudit}
            <Panel title="Recent activity">
                {#snippet actions()}
                    <div class="h-4 w-14 skeleton"></div>
                {/snippet}
                {@render recentSkeleton()}
            </Panel>
        {:else if recent}
            <Panel title="Recent activity">
                {#snippet actions()}
                    {@render link("/admin/audit-log", "View all")}
                {/snippet}
                {#if recent.length === 0}
                    <EmptyState compact icon={SolarHistory} title="Nothing logged yet" />
                {:else}
                    <ul class="flex flex-col gap-1">
                        {#each recent as entry (entry.id)}
                            {const cfg = $derived(actionConfig(entry.action))}
                            {const text = $derived(recentResolver ? describeText(entry, recentResolver) : cfg.label)}
                            <li class="flex items-start gap-2.5 py-1.5">
                                <cfg.icon class={cn("mt-0.5 size-4 shrink-0", VARIANT_TEXT[cfg.variant])} />
                                <div class="flex min-w-0 flex-1 flex-col">
                                    <span class="truncate text-sm text-taupe-200" data-tip={text}>
                                        {text.charAt(0).toUpperCase() + text.slice(1)}
                                    </span>
                                    <span class="truncate text-xs text-taupe-500" data-tip={formatDateTime(entry.createdAt)}>
                                        {(recentResolver && actorOf(entry, recentResolver)?.name) ?? "System"} · {formatRelativeTime(entry.createdAt)}
                                    </span>
                                </div>
                            </li>
                        {/each}
                    </ul>
                {/if}
            </Panel>
        {/if}
    </div>

    <p class="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-taupe-500" data-tip="Includes thumbnails">
        <SolarGallery class="size-4" />
        {#if storage === undefined}
            <span class="h-3.5 w-52 skeleton"></span>
        {:else if storage}
            Community base photos: {fmt(storage.photos)}
            {storage.photos === 1 ? "photo" : "photos"}, {formatBytes(storage.bytes)} used
        {:else}
            Community photo storage is unavailable
        {/if}
    </p>
</div>
