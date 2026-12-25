<script lang="ts">
    import { authClient } from "#lib/auth.js";
    import FilterChip from "#lib/components/grid/FilterChip.svelte";
    import FilterChips from "#lib/components/grid/FilterChips.svelte";
    import Button from "#lib/components/ui/Button.svelte";
    import EmptyState from "#lib/components/ui/EmptyState.svelte";
    import Input from "#lib/components/ui/Input.svelte";
    import ListHeader from "#lib/components/ui/ListHeader.svelte";
    import PageHeader from "#lib/components/ui/PageHeader.svelte";
    import { roleOptions } from "#lib/components/ui/RoleBadge.svelte";
    import Select from "#lib/components/ui/Select.svelte";
    import Seo from "#lib/components/ui/Seo.svelte";
    import { InfiniteRows } from "#lib/components/ui/table/infinite.svelte.js";
    import UserPanel, { type ManagedUser, type UserChange } from "#lib/components/UserPanel.svelte";
    import { loadGuildNicknames } from "#lib/discordNicknames.js";
    import { toast } from "#lib/toast.js";
    import { cn, errorMessage } from "#lib/utils.js";
    import { infiniteScroll } from "#lib/utils/infiniteScroll.js";
    import { getAdminUsers, type GetAdminUsersData } from "@repo/clashofclans-client";
    import { onDestroy } from "svelte";
    import SolarForbiddenCircle from "~icons/solar/forbidden-circle-bold-duotone";
    import SolarKey from "~icons/solar/key-bold-duotone";
    import SolarRefresh from "~icons/solar/refresh-linear";
    import SolarShieldKeyhole from "~icons/solar/shield-keyhole-bold-duotone";
    import SolarUserCheck from "~icons/solar/user-check-rounded-bold-duotone";
    import SolarUserCross from "~icons/solar/user-cross-rounded-bold-duotone";
    import SolarUsersGroup from "~icons/solar/users-group-rounded-bold-duotone";
    import { ROW, ROW_HEIGHT } from "./row";
    import UserRow from "./UserRow.svelte";

    type Query = NonNullable<GetAdminUsersData["query"]>;

    const SORTS: { value: string; label: string; query: Query }[] = [
        { value: "oldest", label: "Oldest first", query: { sortBy: "createdAt", sortDirection: "asc" } },
        { value: "newest", label: "Newest first", query: { sortBy: "createdAt", sortDirection: "desc" } },
        { value: "az", label: "Name A to Z", query: { sortBy: "name", sortDirection: "asc" } },
        { value: "za", label: "Name Z to A", query: { sortBy: "name", sortDirection: "desc" } },
    ];

    const session = authClient.useSession();
    let panel = $state<UserPanel>();
    let scroller = $state<HTMLElement>();
    let guildNicknames: Record<string, string> = {};
    let nicknamesLoading = $state(true);
    let failed = $state(false);
    let restarting = $state(false);

    let searchText = $state("");
    // Kept apart from the field, or typing while more rows load would mix two searches.
    let query = $state("");
    let searchTimer: ReturnType<typeof setTimeout> | undefined;
    let sort = $state("oldest");
    let roleFilter = $state("");
    let apiAccessFilter = $state<boolean | null>(null);
    let roleCounts = $state<Record<string, number> | null>(null);
    let apiAccessCounts = $state({ granted: 0, none: 0 });
    let bannedOnly = $state(false);
    let bannedCount = $state(0);
    let serverFilter = $state<boolean | null>(null);
    let serverCounts = $state<{ in: number; out: number } | null>(null);

    const filtered = $derived(!!query || !!roleFilter || apiAccessFilter !== null || serverFilter !== null || bannedOnly);
    const roleChips = [...roleOptions].reverse();

    const withNickname = (user: ManagedUser) => ({ ...user, discordNickname: user.discordId ? guildNicknames[user.discordId] : undefined });

    const list = new InfiniteRows<ManagedUser>(async (offset, limit) => {
        const params: Query = { limit, offset, ...SORTS.find((s) => s.value === sort)?.query };
        if (query) params.search = query;
        if (roleFilter) params.role = roleFilter;
        if (apiAccessFilter !== null) params.apiAccess = String(apiAccessFilter);
        if (serverFilter !== null) params.inServer = String(serverFilter);
        if (bannedOnly) params.banned = "true";
        failed = false;
        try {
            const { data, error } = await getAdminUsers({ query: params });
            if (!data) throw new Error(errorMessage(error));
            roleCounts = data.data.roleCounts;
            apiAccessCounts = data.data.apiAccessCounts;
            bannedCount = data.data.bannedCount;
            serverCounts = data.data.serverCounts;
            return { rows: (data.data.users as ManagedUser[]).map(withNickname), total: data.data.total };
        } catch (error) {
            failed = true;
            toast.error("Failed to load users", { description: errorMessage(error) });
            return null;
        }
    });

    const OVERSCAN = 8;
    let scrollTop = $state(0);
    let viewHeight = $state(0);
    const first = $derived(Math.max(0, Math.floor(scrollTop / ROW_HEIGHT) - OVERSCAN));
    const last = $derived(Math.min(list.rows.length, Math.ceil((scrollTop + viewHeight) / ROW_HEIGHT) + OVERSCAN));

    async function restart() {
        restarting = true;
        scroller?.scrollTo({ top: 0 });
        await list.reset();
        if (failed) list.rows = [];
        if (!list.loading) restarting = false;
    }

    function search(delay: number) {
        clearTimeout(searchTimer);
        searchTimer = setTimeout(() => {
            if (query === searchText.trim()) return;
            query = searchText.trim();
            restart();
        }, delay);
    }
    onDestroy(() => clearTimeout(searchTimer));

    function handleRoleFilter(role: string) {
        roleFilter = roleFilter === role ? "" : role;
        restart();
    }

    function handleApiAccessFilter(granted: boolean) {
        apiAccessFilter = apiAccessFilter === granted ? null : granted;
        restart();
    }

    function handleServerFilter(inServer: boolean) {
        serverFilter = serverFilter === inServer ? null : inServer;
        restart();
    }

    function clearFilters() {
        clearTimeout(searchTimer);
        searchText = query = roleFilter = "";
        apiAccessFilter = serverFilter = null;
        bannedOnly = false;
        restart();
    }

    function changed(change: UserChange, user: ManagedUser) {
        if (change !== "removed")
            list.update(
                (u) => u.id === user.id,
                () => withNickname(user),
            );
        void list.refresh();
    }

    function onRowKeydown(event: KeyboardEvent) {
        const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
        const row = event.target as HTMLElement;
        if (!step || !row.matches("[data-row]")) return;
        event.preventDefault();
        const index = list.rows.findIndex((u) => u.id === row.dataset.row);
        const next = list.rows[index + step];
        if (index < 0 || !next) return;
        row.closest("ul")
            ?.querySelector<HTMLElement>(`[data-row="${CSS.escape(next.id)}"]`)
            ?.focus();
        if (panel?.isOpenFor(row.dataset.row!)) void panel.open(next);
    }

    async function loadNicknames() {
        guildNicknames = await loadGuildNicknames();
        nicknamesLoading = false;
        list.update((u) => !!u.discordId, withNickname);
    }

    void list.reset();
    void loadNicknames();
</script>

{#snippet rowSkeleton(i: number)}
    <div class={ROW}>
        <div class="flex items-center gap-3">
            <div class="size-9 shrink-0 skeleton rounded-full"></div>
            <div class="flex flex-col">
                <div class="flex h-5 items-center"><div class="h-3.5 skeleton" style:width="{5 + ((i * 3) % 4)}rem"></div></div>
                <div class="flex h-4 items-center"><div class="h-3 w-32 skeleton"></div></div>
            </div>
        </div>
        <div class="flex gap-1">
            <div class="size-7 skeleton rounded-lg"></div>
            <div class="hidden size-7 skeleton rounded-lg @3xl:block"></div>
        </div>
        <div class="hidden h-3 w-14 skeleton @3xl:block"></div>
        <div class="hidden h-3 w-12 skeleton @3xl:block"></div>
        <div class="hidden h-3.5 skeleton @5xl:block" style:width="{6 + ((i * 5) % 4)}rem"></div>
        <div class="hidden h-3 w-16 skeleton @3xl:block"></div>
    </div>
{/snippet}

<Seo
    title="Users"
    description="Manage users in your server. View user details, edit roles and permissions, and perform administrative actions etc."
/>

<div class="flex size-full flex-col">
    <div class="flex flex-col gap-3 p-4 pb-3 lg:p-6 lg:pb-3">
        <PageHeader
            title="Users"
            subtitleLoading={list.loading && list.rows.length === 0}
            subtitle="{list.total.toLocaleString()} user{list.total === 1 ? '' : 's'}{filtered ? ' found' : ''}"
        >
            {#snippet actions()}
                <Input
                    type="search"
                    placeholder="Search users"
                    aria-label="Search users"
                    bind:value={searchText}
                    oninput={() => search(300)}
                    onchange={() => search(0)}
                    class="min-w-36 flex-1 @4xl:max-w-80"
                />
                <Select aria-label="Sort by" options={SORTS} bind:value={sort} onValueChange={restart} class="w-40 shrink-0" />
            {/snippet}
        </PageHeader>

        {#if list.loading && !roleCounts}
            <div class="flex items-center gap-1.5 overflow-hidden" aria-hidden="true">
                {#each [127, 99, 107, 117, 115, 123, 118, 152, 121, 143, 108] as width, i (i)}
                    <div class={cn("h-8 shrink-0 skeleton rounded-xl", [6, 8, 10].includes(i) && "ml-4")} style:width="{width}px"></div>
                {/each}
            </div>
        {:else if roleCounts}
            <FilterChips label="Filter users">
                {#each roleChips as r (r.value)}
                    {const count = $derived(roleCounts[r.value] ?? 0)}
                    <FilterChip
                        icon={r.icon}
                        label={r.label}
                        {count}
                        tone={r.variant}
                        active={roleFilter === r.value}
                        disabled={!count && roleFilter !== r.value}
                        onclick={() => handleRoleFilter(r.value)}
                    />
                {/each}
                <FilterChip
                    icon={SolarKey}
                    label="API access"
                    count={apiAccessCounts.granted}
                    tone="green"
                    active={apiAccessFilter === true}
                    disabled={!apiAccessCounts.granted && apiAccessFilter !== true}
                    onclick={() => handleApiAccessFilter(true)}
                    class="ml-4"
                />
                <FilterChip
                    icon={SolarShieldKeyhole}
                    label="No API access"
                    count={apiAccessCounts.none}
                    active={apiAccessFilter === false}
                    disabled={!apiAccessCounts.none && apiAccessFilter !== false}
                    onclick={() => handleApiAccessFilter(false)}
                />
                {#if serverCounts}
                    <FilterChip
                        icon={SolarUserCheck}
                        label="In server"
                        count={serverCounts.in}
                        tone="blue"
                        active={serverFilter === true}
                        disabled={!serverCounts.in && serverFilter !== true}
                        onclick={() => handleServerFilter(true)}
                        class="ml-4"
                    />
                    <FilterChip
                        icon={SolarUserCross}
                        label="Not in server"
                        count={serverCounts.out}
                        tone="amber"
                        active={serverFilter === false}
                        disabled={!serverCounts.out && serverFilter !== false}
                        onclick={() => handleServerFilter(false)}
                    />
                {/if}
                <FilterChip
                    icon={SolarForbiddenCircle}
                    label="Banned"
                    count={bannedCount}
                    tone="red"
                    active={bannedOnly}
                    disabled={!bannedCount && !bannedOnly}
                    onclick={() => {
                        bannedOnly = !bannedOnly;
                        restart();
                    }}
                    class="ml-4"
                />
            </FilterChips>
        {/if}
    </div>

    <div
        bind:this={scroller}
        bind:clientHeight={viewHeight}
        onscroll={() => (scrollTop = scroller?.scrollTop ?? 0)}
        class="min-h-0 flex-1 scroll-pt-12 overflow-y-auto px-4 pb-4 [--bar-end:1.25rem] lg:px-6 lg:pb-6"
    >
        {#if list.rows.length > 0 || list.loading}
            <div
                class={cn(
                    "@container rounded-3xl bg-taupe-900 p-1.5 transition-opacity duration-200",
                    restarting && list.rows.length > 0 && "opacity-60",
                )}
            >
                <ListHeader row={ROW} class="hidden @3xl:block">
                    <span>User</span>
                    <span>Accounts</span>
                    <span>Discord</span>
                    <span>Strikes</span>
                    <span class="hidden @5xl:block">Server nickname</span>
                    <span>Last active</span>
                </ListHeader>
                {#if list.rows.length > 0}
                    <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
                    <ul
                        aria-label="Users"
                        onkeydown={onRowKeydown}
                        style:padding-top="{first * ROW_HEIGHT}px"
                        style:padding-bottom="{(list.rows.length - last) * ROW_HEIGHT}px"
                    >
                        {#each list.rows.slice(first, last) as user (user.id)}
                            <UserRow
                                {user}
                                me={$session.data?.user}
                                {nicknamesLoading}
                                selected={!!panel?.isOpenFor(user.id)}
                                onOpen={() => panel?.open(user)}
                                onToggleBan={() => panel?.toggleBan(user)}
                                onRemove={() => panel?.askRemove(user)}
                            />
                        {/each}
                    </ul>
                {/if}
                {#if list.hasMore || list.rows.length === 0}
                    {#if failed}
                        <div class="flex justify-center p-3">
                            <Button size="sm" onclick={() => list.loadMore()}><SolarRefresh class="size-4" />Try again</Button>
                        </div>
                    {:else}
                        {#if !list.loading}<div {@attach infiniteScroll(() => list.loadMore())}></div>{/if}
                        <div aria-busy="true">
                            {#each { length: list.rows.length ? 3 : 12 }, i (i)}{@render rowSkeleton(i)}{/each}
                        </div>
                    {/if}
                {/if}
            </div>
        {:else if failed}
            <EmptyState role="alert" tone="red" icon={SolarUsersGroup} title="Couldn't load the users">
                <Button onclick={restart}><SolarRefresh class="size-4.5" />Try again</Button>
            </EmptyState>
        {:else}
            <EmptyState icon={SolarUsersGroup} title="No users match">
                {#if filtered}<Button onclick={clearFilters}>Clear filters</Button>{/if}
            </EmptyState>
        {/if}
    </div>
</div>

<UserPanel
    bind:this={panel}
    onChanged={changed}
    onAccounts={(id, accounts) =>
        list.update(
            (u) => u.id === id,
            () => ({ accounts }),
        )}
/>
