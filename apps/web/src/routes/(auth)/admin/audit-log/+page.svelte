<script lang="ts">
    import AuditActorAvatar from "#lib/components/audit/AuditActorAvatar.svelte";
    import AuditEventSidebar, { type AuditFilterRequest } from "#lib/components/audit/AuditEventSidebar.svelte";
    import AuditMention from "#lib/components/audit/AuditMention.svelte";
    import AuditSentence from "#lib/components/audit/AuditSentence.svelte";
    import { setManageUser } from "#lib/components/audit/manageUser.js";
    import SidePanel from "#lib/components/shell/SidePanel.svelte";
    import { sidePanel } from "#lib/components/shell/sidePanel.svelte.js";
    import Button from "#lib/components/ui/Button.svelte";
    import EmptyState from "#lib/components/ui/EmptyState.svelte";
    import Input from "#lib/components/ui/Input.svelte";
    import PageHeader from "#lib/components/ui/PageHeader.svelte";
    import RawPopup from "#lib/components/ui/RawPopup.svelte";
    import Select from "#lib/components/ui/Select.svelte";
    import Seo from "#lib/components/ui/Seo.svelte";
    import Spinner from "#lib/components/ui/Spinner.svelte";
    import { rowTone, TABLE, TABLE_HEAD, TABLE_ROW } from "#lib/components/ui/table/card.js";
    import { TONE, TONE_HOVER, TONE_TEXT, type Tone } from "#lib/components/ui/tones.js";
    import Tooltip from "#lib/components/ui/Tooltip.svelte";
    import UserCombobox, { type ComboboxUser } from "#lib/components/ui/UserCombobox.svelte";
    import UserPanel from "#lib/components/UserPanel.svelte";
    import {
        actionConfig,
        auditActionOptions,
        auditRangeOptions,
        auditSourceOptions,
        auditTargetOptions,
        createResolver,
        describe,
        EMPTY_LOOKUP,
        mergeLookups,
        type AuditEntry,
        type AuditLookup,
    } from "#lib/config/auditLog.js";
    import { toast } from "#lib/toast.js";
    import { cn, errorMessage, formatDate, formatDateTime } from "#lib/utils.js";
    import { infiniteScroll, scrollParent } from "#lib/utils/infiniteScroll.js";
    import { spotlight } from "#lib/utils/spotlight.js";
    import { compact } from "#lib/utils/viewport.svelte.js";
    import { afterNavigate, replaceState } from "$app/navigation";
    import { page } from "$app/state";
    import { getAdminUsers, getAuditLog, type GetAuditLogData } from "@repo/clashofclans-client";
    import { onMount, tick, untrack } from "svelte";
    import { fly } from "svelte/transition";
    import SolarArrowUp from "~icons/solar/arrow-up-linear";
    import SolarClose from "~icons/solar/close-linear";
    import SolarFilter from "~icons/solar/filter-bold-duotone";
    import SolarHistory from "~icons/solar/history-bold-duotone";
    import SolarIncognito from "~icons/solar/incognito-bold-duotone";
    import SolarKey from "~icons/solar/key-bold-duotone";
    import SolarRefresh from "~icons/solar/refresh-linear";
    import type { PageProps } from "./$types";

    type AuditLogQuery = NonNullable<GetAuditLogData["query"]>;

    const PAGE_SIZE = 50;

    let { data }: PageProps = $props();
    const jump = untrack(() => data.jump);

    let entries = $state<AuditEntry[]>(jump?.entries ?? []);
    let lookup = $state<AuditLookup>(jump?.lookup ?? EMPTY_LOOKUP);
    let total = $state(jump?.total ?? 0);
    let older = $state(jump?.older ?? false);
    let newer = $state(jump?.newer ?? false);
    let climb = $state<"waiting" | "ready" | "loading">("waiting");
    let list = $state<HTMLElement>();
    let loading = $state(!jump);
    let loadingMore = $state(false);
    let failed = $state(false);

    let actionFilter = $state("");
    let targetTypeFilter = $state("");
    let sourceFilter = $state("");
    let rangeFilter = $state("");
    let search = $state("");
    let debouncedSearch = $state("");
    let userFilter = $state<ComboboxUser | null>(null);
    let scope = $state<{ filter: AuditFilterRequest; label: string } | null>(null);

    const resolver = $derived(createResolver(lookup));

    let requestSeq = 0;

    function query() {
        const days = Number(rangeFilter);
        return {
            limit: PAGE_SIZE,
            action: (actionFilter || undefined) as AuditLogQuery["action"] | undefined,
            targetType: ((scope?.filter.targetType ?? targetTypeFilter) || undefined) as AuditLogQuery["targetType"] | undefined,
            targetId: scope?.filter.targetId,
            source: (sourceFilter || undefined) as AuditLogQuery["source"] | undefined,
            involvingUserId: userFilter?.id,
            q: (scope?.filter.q ?? debouncedSearch.trim()) || undefined,
            after: days ? new Date(Date.now() - days * 86_400_000).toISOString() : undefined,
        };
    }

    async function load(append = false) {
        const seq = ++requestSeq;
        if (append) loadingMore = true;
        else loading = true;
        failed = false;
        try {
            const resp = await getAuditLog({ query: { ...query(), olderThan: append ? entries.at(-1)?.id : undefined } });
            if (seq !== requestSeq) return;
            if (!resp.data) {
                failed = true;
                toast.error("Failed to load the audit log", { description: errorMessage(resp.error) });
                return;
            }
            const data = resp.data.data;
            entries = append ? [...entries, ...data.entries] : data.entries;
            older = data.more;
            if (!append && newer) {
                newer = false;
                if (list) scrollParent(list)?.scrollTo({ top: 0, behavior: "instant" });
            }
            // Merged, not replaced, or people in the open event who aren't on the new page would show as ghosts.
            lookup = mergeLookups(lookup, data.lookup);
            total = data.total;
        } catch (e) {
            if (seq !== requestSeq) return;
            failed = true;
            toast.error("Failed to load the audit log", { description: errorMessage(e) });
        } finally {
            if (seq === requestSeq) {
                loading = false;
                loadingMore = false;
            }
        }
    }

    async function loadNewer() {
        const first = entries[0];
        if (!first) return;
        const seq = requestSeq;
        climb = "loading";
        try {
            const resp = await getAuditLog({ query: { limit: PAGE_SIZE, newerThan: first.id } });
            if (seq !== requestSeq) return;
            if (!resp.data) throw new Error(errorMessage(resp.error));
            const row = document.getElementById(`event-${first.id}`);
            const before = row?.getBoundingClientRect().top ?? 0;
            entries = [...resp.data.data.entries, ...entries];
            lookup = mergeLookups(lookup, resp.data.data.lookup);
            newer = resp.data.data.more;
            await tick();
            // Safari doesn't hold the scroll position when rows are added above.
            if (row && list) scrollParent(list)?.scrollBy({ top: row.getBoundingClientRect().top - before, behavior: "instant" });
            climb = "ready";
        } catch (e) {
            if (seq !== requestSeq) return;
            climb = "waiting";
            toast.error("Couldn't load newer events", { description: errorMessage(e) });
        }
    }

    $effect(() => {
        const value = search;
        const handle = setTimeout(() => (debouncedSearch = value), 300);
        return () => clearTimeout(handle);
    });

    let ready = !!jump;
    $effect(() => {
        actionFilter;
        targetTypeFilter;
        sourceFilter;
        rangeFilter;
        debouncedSearch;
        userFilter;
        scope;
        if (ready) ready = false;
        else untrack(() => load());
    });

    function resetFilters() {
        actionFilter = "";
        targetTypeFilter = "";
        sourceFilter = "";
        rangeFilter = "";
        search = "";
        debouncedSearch = "";
        userFilter = null;
        scope = null;
    }

    const filterOn = (tone: Tone) => cn(TONE[tone], TONE_HOVER[tone], "[&_button]:text-inherit [&_input]:text-inherit");
    const pickedFilters = $derived([actionFilter, targetTypeFilter, sourceFilter, rangeFilter, userFilter].filter(Boolean).length);
    const hasFilters = $derived(!!(actionFilter || targetTypeFilter || sourceFilter || rangeFilter || search || userFilter || scope));

    async function searchUsers(q: string): Promise<ComboboxUser[]> {
        try {
            const resp = await getAdminUsers({ query: { search: q, limit: 8 } });
            if (resp.data) return resp.data.data.users as ComboboxUser[];
        } catch {}
        return [];
    }

    const dayFmt = new Intl.DateTimeFormat(undefined, { weekday: "long", month: "short", day: "numeric" });
    const timeFmt = new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit" });
    function dayLabel(d: Date) {
        const today = new Date();
        const startOf = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
        const diff = Math.round((startOf(today) - startOf(d)) / 86_400_000);
        if (diff === 0) return "Today";
        if (diff === 1) return "Yesterday";
        if (d.getFullYear() !== today.getFullYear()) return formatDate(d);
        return dayFmt.format(d);
    }
    const groups = $derived.by(() => {
        const out: { label: string; entries: AuditEntry[] }[] = [];
        for (const e of entries) {
            const label = dayLabel(new Date(e.createdAt));
            const last = out.at(-1);
            if (last?.label === label) last.entries.push(e);
            else out.push({ label, entries: [e] });
        }
        return out;
    });

    let eventSidebar: SidePanel | null = $state(null);
    let selected = $state<AuditEntry | null>(null);
    let openId = $state<number | null>(null);

    function setParam(name: "event" | "user", value: number | null) {
        // `replaceState` doesn't update `page.url`.
        const url = new URL(location.href);
        if (value === null) url.searchParams.delete(name);
        else url.searchParams.set(name, String(value));
        if (url.href !== location.href) replaceState(url, page.state);
    }

    const eventLink = (id: number) => `${page.url.origin}${page.url.pathname}?event=${id}`;

    function openEvent(entry: AuditEntry) {
        selected = entry;
        openId = entry.id;
        eventSidebar?.open(`event-${entry.id}`);
        setParam("event", entry.id);
    }

    $effect(() => {
        if (!sidePanel.isOpen && openId !== null) {
            untrack(() => {
                openId = null;
                setParam("event", null);
            });
        }
    });

    onMount(() => {
        if ("linkIssue" in data) {
            toast.error("Couldn't open that event", { description: data.linkIssue });
            setParam("event", null);
        }
        const linked = entries.find((e) => e.id === jump?.id);
        if (!linked) return;
        openEvent(linked);
        // The layout scrolls a new page to the top first.
        const frame = requestAnimationFrame(() => {
            const row = document.getElementById(`event-${linked.id}`);
            if (row) spotlight(row, () => (climb = "ready"));
        });
        return () => cancelAnimationFrame(frame);
    });

    afterNavigate(async ({ to, shallow }) => {
        const id = to?.url.searchParams.get("user");
        if (!id || shallow) return;
        const resp = await getAdminUsers({ query: { id, limit: 1 } });
        setParam("user", null);
        const [user] = (resp.data?.data.users ?? []) as ComboboxUser[];
        if (!user) {
            toast.error("Couldn't find that member", { description: errorMessage(resp.error) });
            return;
        }
        resetFilters();
        userFilter = user;
    });

    function applyScope(filter: AuditFilterRequest, label: string) {
        if (compact.current) eventSidebar?.close();
        if (filter.involvingUserId) {
            const u = resolver.user(filter.involvingUserId);
            userFilter = { id: filter.involvingUserId, name: u.name, image: u.image, role: u.role, discordId: u.discordId };
            scope = null;
            return;
        }
        scope = { filter, label };
        actionFilter = "";
        targetTypeFilter = "";
        search = "";
        debouncedSearch = "";
    }

    let userPanel = $state<UserPanel>();
    setManageUser((id) => userPanel?.open(id));
</script>

{#snippet rowSkeleton(i: number)}
    <div class={cn(TABLE_ROW, "min-h-13")}>
        <div class="size-8 shrink-0 skeleton rounded-full"></div>
        <div class="h-3.5 w-16 skeleton"></div>
        <div class="-ml-2 h-3.5 skeleton" style:width="{25 + ((i * 17) % 5) * 7}%"></div>
        <div class="ml-auto h-3 w-12 shrink-0 skeleton"></div>
    </div>
{/snippet}

{#snippet filters(select: string, user: string, off = "")}
    <UserCombobox bind:value={userFilter} search={searchUsers} placeholder="Anyone" class={cn(user, off && "*:data-[part=control]:bg-taupe-700")} />
    <Select
        bind:value={() => actionFilter || undefined, (value) => (actionFilter = value ?? "")}
        options={auditActionOptions}
        placeholder="Action"
        class={cn(select, actionFilter && !off && "w-56")}
        triggerClass={actionFilter ? filterOn(actionConfig(actionFilter).variant) : off}
    />
    <Select
        bind:value={() => targetTypeFilter || undefined, (value) => (targetTypeFilter = value ?? "")}
        options={auditTargetOptions}
        placeholder="Target"
        class={select}
        triggerClass={targetTypeFilter ? filterOn("blue") : off}
        disabled={!!scope?.filter.targetType}
    />
    <Select
        bind:value={() => sourceFilter || undefined, (value) => (sourceFilter = value ?? "")}
        options={auditSourceOptions}
        placeholder="Source"
        class={select}
        triggerClass={sourceFilter ? filterOn("blue") : off}
    />
    <Select
        bind:value={() => rangeFilter || undefined, (value) => (rangeFilter = value ?? "")}
        options={auditRangeOptions}
        placeholder="Time"
        class={select}
        triggerClass={rangeFilter ? filterOn("blue") : off}
    />
{/snippet}

<Seo title="Audit Log" description="View server actions audit log" />

<div class="@container flex min-h-full flex-col gap-4">
    <PageHeader
        title="Audit log"
        subtitleLoading={loading && entries.length === 0}
        subtitle="{total.toLocaleString()} event{total === 1 ? '' : 's'}{hasFilters ? ' found' : ' recorded'}"
    />

    <div class="flex items-center gap-2">
        <Input
            bind:value={search}
            type="search"
            placeholder="Search names, tags, IDs"
            aria-label="Search the audit log"
            class="min-w-0 flex-1"
            disabled={!!scope}
        />
        <div class="hidden items-center gap-2 @5xl:flex">
            {@render filters("w-36", "w-40")}
        </div>
        <RawPopup
            placement="bottom-end"
            label="Filters"
            class="flex h-10 shrink-0 items-center gap-2 rounded-2xl bg-taupe-800 px-4 text-sm font-medium text-taupe-100 hover:bg-taupe-700 @5xl:hidden"
            contentClass="w-72"
        >
            {#snippet trigger()}
                <SolarFilter class="size-4.5" />Filters
                {#if pickedFilters}<span class="tabular-nums {TONE_TEXT.blue}">{pickedFilters}</span>{/if}
            {/snippet}
            <div class="flex flex-col gap-2">{@render filters("w-full", "w-full", "bg-taupe-700 hover:bg-taupe-600")}</div>
        </RawPopup>
        {#if hasFilters}
            <Button variant="ghost" class="px-3" onclick={resetFilters}>Clear</Button>
        {/if}
        <Button variant="ghost" class="px-3" tooltip="Refresh" tooltipPlacement="bottom" disabled={loading} onclick={() => load()}>
            <SolarRefresh class="size-4.5" />
        </Button>
    </div>

    {#if scope}
        <div class="flex items-center gap-2 text-sm">
            <span class="text-taupe-400">Showing events for</span>
            <button
                type="button"
                class="tap inline-flex min-w-0 items-center gap-1.5 rounded-xl py-1 pr-2 pl-3 outline-none focus-visible:ring-2 focus-visible:ring-taupe-400/70 {TONE.blue} {TONE_HOVER.blue}"
                aria-label="Stop filtering by {scope.label}"
                onclick={() => (scope = null)}
            >
                <span class="truncate">{scope.label}</span>
                <SolarClose class="size-3.5 shrink-0" />
            </button>
        </div>
    {/if}

    {#if loading && entries.length === 0}
        <div class="flex flex-col gap-3" aria-busy="true">
            {#each [6, 4] as rows, g (g)}
                <section class={TABLE}>
                    <div class={TABLE_HEAD}><div class="h-3.5 w-20 skeleton"></div></div>
                    {#each { length: rows }, i (i)}{@render rowSkeleton(i + g * 7)}{/each}
                </section>
            {/each}
        </div>
    {:else if entries.length === 0}
        {#if failed}
            <EmptyState role="alert" tone="red" icon={SolarHistory} title="Couldn't load the audit log">
                <Button onclick={() => load()}><SolarRefresh class="size-4.5" />Try again</Button>
            </EmptyState>
        {:else if hasFilters}
            <EmptyState icon={SolarHistory} title="No events match"><Button onclick={resetFilters}>Clear filters</Button></EmptyState>
        {:else}
            <EmptyState icon={SolarHistory} title="Nothing recorded yet" />
        {/if}
    {:else}
        <div
            bind:this={list}
            class={cn("relative flex flex-col gap-3 transition-opacity duration-200 [overflow-anchor:none]", loading && "opacity-60")}
        >
            {#if newer}
                {#if climb === "ready"}<div {@attach infiniteScroll(loadNewer)} class="absolute top-0"></div>{/if}
                <div class="pointer-events-none sticky top-4 z-10 -mb-3 flex h-0 justify-center" transition:fly={{ y: -16, duration: 200 }}>
                    <Button size="sm" class="pointer-events-auto bg-taupe-700 shadow-lg shadow-black/40" onclick={() => load()}>
                        {#if climb === "loading"}<Spinner class="size-4" />{:else}<SolarArrowUp class="size-4" />{/if}Back to newest
                    </Button>
                </div>
            {/if}
            {#each groups as group (group.label)}
                <section class={TABLE}>
                    <h2 class={cn(TABLE_HEAD, "text-sm font-semibold text-taupe-50")}>{group.label}</h2>
                    {#each group.entries as entry (entry.id)}
                        <!-- Not a <button>, it holds other triggers. -->
                        <div
                            id="event-{entry.id}"
                            role="button"
                            tabindex="0"
                            class={cn(
                                TABLE_ROW,
                                "min-h-13 cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-taupe-400/70 focus-visible:ring-inset",
                                rowTone(openId === entry.id),
                            )}
                            onclick={() => openEvent(entry)}
                            onkeydown={(e: KeyboardEvent) => {
                                if (e.target === e.currentTarget && (e.key === "Enter" || e.key === " ")) {
                                    e.preventDefault();
                                    openEvent(entry);
                                }
                            }}
                        >
                            <AuditActorAvatar {entry} {resolver} />
                            <p class="line-clamp-2 min-w-0 flex-1 text-sm leading-5 text-taupe-300 @2xl:line-clamp-1">
                                {#if entry.actorId}
                                    <AuditMention entity={{ type: "user", id: entry.actorId }} {resolver} nameOnly />
                                {:else}
                                    <span class="font-medium text-taupe-50">System</span>
                                {/if}
                                <AuditSentence segments={describe(entry)} {resolver} />
                            </p>
                            <span class="flex shrink-0 items-center gap-2 text-xs text-taupe-400 tabular-nums">
                                {#if entry.context?.impersonatorId && entry.context.impersonatorId !== entry.actorId}
                                    <Tooltip title="Done by someone impersonating them" placement="top">
                                        <SolarIncognito class="size-4 {TONE_TEXT.purple}" aria-label="Impersonated" />
                                    </Tooltip>
                                {/if}
                                {#if entry.source === "api"}
                                    <Tooltip title="Through the API key {entry.apiKeyName ?? 'unnamed'}" placement="top">
                                        <SolarKey class="size-4 {TONE_TEXT.green}" aria-label="Through an API key" />
                                    </Tooltip>
                                {/if}
                                <time datetime={new Date(entry.createdAt).toISOString()} data-tip={formatDateTime(entry.createdAt)}>
                                    {timeFmt.format(new Date(entry.createdAt))}
                                </time>
                            </span>
                        </div>
                    {/each}
                </section>
            {/each}

            {#if failed}
                <Button class="self-center" onclick={() => load(true)}><SolarRefresh class="size-4.5" />Try again</Button>
            {:else if older}
                {#if !loadingMore}<div {@attach infiniteScroll(() => load(true))}></div>{/if}
                <div class={TABLE} aria-busy="true">
                    {#each { length: 3 }, i (i)}{@render rowSkeleton(i)}{/each}
                </div>
            {/if}
        </div>
    {/if}
</div>

<SidePanel
    bind:this={eventSidebar}
    title={selected ? actionConfig(selected.action).label : undefined}
    description={selected ? formatDateTime(selected.createdAt) : undefined}
>
    {#if selected}
        <AuditEventSidebar
            entry={selected}
            {resolver}
            link={eventLink(selected.id)}
            onFilter={applyScope}
            onManageUser={(userId) => userPanel?.open(userId)}
        />
    {/if}
</SidePanel>

<UserPanel bind:this={userPanel} onChanged={() => load()} />
