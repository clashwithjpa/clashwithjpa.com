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
    import { infiniteScroll } from "#lib/utils/infiniteScroll.js";
    import { compact } from "#lib/utils/viewport.svelte.js";
    import { afterNavigate, replaceState } from "$app/navigation";
    import { page } from "$app/state";
    import { getAdminUsers, getAuditLog, getAuditLogEntry, type GetAuditLogData } from "@repo/clashofclans-client";
    import { onMount, untrack } from "svelte";
    import SolarClose from "~icons/solar/close-linear";
    import SolarFilter from "~icons/solar/filter-bold-duotone";
    import SolarHistory from "~icons/solar/history-bold-duotone";
    import SolarIncognito from "~icons/solar/incognito-bold-duotone";
    import SolarKey from "~icons/solar/key-bold-duotone";
    import SolarRefresh from "~icons/solar/refresh-linear";

    type AuditLogQuery = NonNullable<GetAuditLogData["query"]>;

    const PAGE_SIZE = 50;

    let entries = $state<AuditEntry[]>([]);
    let lookup = $state<AuditLookup>(EMPTY_LOOKUP);
    let total = $state(0);
    let loading = $state(true);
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

    function query(offset: number) {
        const days = Number(rangeFilter);
        return {
            limit: PAGE_SIZE,
            offset,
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
            const resp = await getAuditLog({ query: query(append ? entries.length : 0) });
            if (seq !== requestSeq) return;
            if (!resp.data) {
                failed = true;
                toast.error("Failed to load the audit log", { description: errorMessage(resp.error) });
                return;
            }
            const data = resp.data.data;
            const known = new Set(append ? entries.map((e) => e.id) : []);
            entries = append ? [...entries, ...data.entries.filter((e) => !known.has(e.id))] : data.entries;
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

    $effect(() => {
        const value = search;
        const handle = setTimeout(() => (debouncedSearch = value), 300);
        return () => clearTimeout(handle);
    });

    $effect(() => {
        actionFilter;
        targetTypeFilter;
        sourceFilter;
        rangeFilter;
        debouncedSearch;
        userFilter;
        scope;
        untrack(() => load());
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

    onMount(async () => {
        const id = Number(page.url.searchParams.get("event"));
        if (!Number.isInteger(id) || id <= 0) return;
        const resp = await getAuditLogEntry({ path: { id } });
        if (!resp.data) {
            toast.error(`Couldn't open event ${id}`, { description: errorMessage(resp.error) });
            setParam("event", null);
            return;
        }
        lookup = mergeLookups(lookup, resp.data.data.lookup);
        openEvent(resp.data.data.entry);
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
    <div class="flex h-13 items-center gap-3.5 px-3">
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
        <div class="flex flex-col gap-5" aria-busy="true">
            {#each [6, 4] as rows, g (g)}
                <section class="flex flex-col gap-2">
                    <div class="flex h-5 items-center px-3"><div class="h-3.5 w-20 skeleton"></div></div>
                    <div class="rounded-3xl bg-taupe-900 p-1.5">
                        {#each { length: rows }, i (i)}{@render rowSkeleton(i + g * 7)}{/each}
                    </div>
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
        <div class={cn("flex flex-col gap-5 transition-opacity duration-200", loading && "opacity-60")}>
            {#each groups as group (group.entries[0]!.id)}
                <section class="flex flex-col gap-2">
                    <h2 class="px-3 text-sm font-medium text-taupe-400">{group.label}</h2>
                    <div class="rounded-3xl bg-taupe-900 p-1.5">
                        {#each group.entries as entry (entry.id)}
                            <!-- Not a <button>, it holds other triggers. -->
                            <div
                                role="button"
                                tabindex="0"
                                class={cn(
                                    "flex min-h-13 cursor-pointer items-center gap-3.5 rounded-2xl px-3 py-2 transition-colors duration-150 outline-none hover:bg-taupe-800 focus-visible:ring-2 focus-visible:ring-taupe-400/70",
                                    openId === entry.id && "bg-taupe-800",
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
                                            <SolarKey class="size-4" aria-label="Through an API key" />
                                        </Tooltip>
                                    {/if}
                                    <time datetime={new Date(entry.createdAt).toISOString()} data-tip={formatDateTime(entry.createdAt)}>
                                        {timeFmt.format(new Date(entry.createdAt))}
                                    </time>
                                </span>
                            </div>
                        {/each}
                    </div>
                </section>
            {/each}

            {#if failed}
                <Button class="self-center" onclick={() => load(true)}><SolarRefresh class="size-4.5" />Try again</Button>
            {:else if entries.length < total}
                {#if !loadingMore}<div {@attach infiniteScroll(() => load(true))}></div>{/if}
                <div class="rounded-3xl bg-taupe-900 p-1.5" aria-busy="true">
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
