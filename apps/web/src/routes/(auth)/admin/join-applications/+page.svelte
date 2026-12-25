<script lang="ts">
    /* oxlint-disable typescript/no-explicit-any */
    import CopyTag from "#lib/components/grid/CopyTag.svelte";
    import FilterChip from "#lib/components/grid/FilterChip.svelte";
    import FilterChips from "#lib/components/grid/FilterChips.svelte";
    import ActionMenu from "#lib/components/ui/ActionMenu.svelte";
    import Avatar from "#lib/components/ui/Avatar.svelte";
    import Badge from "#lib/components/ui/Badge.svelte";
    import Button from "#lib/components/ui/Button.svelte";
    import ConfirmationDialog from "#lib/components/ui/ConfirmationDialog.svelte";
    import EmptyState from "#lib/components/ui/EmptyState.svelte";
    import Input from "#lib/components/ui/Input.svelte";
    import PageHeader from "#lib/components/ui/PageHeader.svelte";
    import Seo from "#lib/components/ui/Seo.svelte";
    import Spinner from "#lib/components/ui/Spinner.svelte";
    import type { Tone } from "#lib/components/ui/tones.js";
    import TownHall from "#lib/components/ui/TownHall.svelte";
    import type { Role } from "#lib/config/roles.js";
    import { toast } from "#lib/toast.js";
    import { cn, errorMessage, formatDateTime, formatRelativeTime } from "#lib/utils.js";
    import { details } from "#lib/utils/names.js";
    import {
        clearAcceptedJoinApplications,
        deleteJoinApplication,
        getJoinApplications,
        updateJoinApplicationStatus,
        type GetJoinApplicationsResponse,
    } from "@repo/clashofclans-client";
    import { onDestroy, untrack } from "svelte";
    import SolarCheck from "~icons/solar/check-linear";
    import SolarClose from "~icons/solar/close-linear";
    import SolarInboxLine from "~icons/solar/inbox-line-bold-duotone";
    import SolarSquareArrowRightUp from "~icons/solar/square-arrow-right-up-linear";
    import SolarTrashBinTrash from "~icons/solar/trash-bin-trash-bold-duotone";
    import SolarUndoLeft from "~icons/solar/undo-left-linear";

    let { data }: { data: { canDelete: boolean } } = $props();

    type Application = GetJoinApplicationsResponse["data"]["applications"][number];
    type Status = Application["status"];

    let applications = $state<Application[]>([]);
    // Rendering 100 cards of ark-ui tooltips at once blocked the main thread for ~600ms, so they come in a batch per frame.
    const REVEAL_BATCH = 4;
    let revealed = $state(REVEAL_BATCH);
    let revealRun = 0;
    let shownApplications = $derived(applications.slice(0, revealed));
    let total = $state(0);
    let loading = $state(true);
    let statusFilter = $state<Status | "all">("pending");
    let searchText = $state("");
    let query = $state("");
    let searching = $state(false);
    let searchTimer: ReturnType<typeof setTimeout> | undefined;
    let processingId = $state<number | null>(null);
    let clearingAccepted = $state(false);
    // One shared dialog, because each one mounts its own matchMedia listener.
    let clearOpen = $state(false);
    let deleteOpen = $state(false);
    let deleteTarget = $state<Application | null>(null);

    const STATUS_FILTERS: { key: Status | "all"; label: string; tone: Tone }[] = [
        { key: "pending", label: "Pending", tone: "amber" },
        { key: "accepted", label: "Accepted", tone: "green" },
        { key: "rejected", label: "Rejected", tone: "red" },
        { key: "all", label: "All", tone: "ghost" },
    ];

    let loadId = 0;
    async function load() {
        const id = ++loadId;
        loading = true;
        try {
            const resp = await getJoinApplications({
                query: {
                    status: statusFilter === "all" ? undefined : statusFilter,
                    search: query || undefined,
                    limit: 100,
                    offset: 0,
                },
            });
            if (id !== loadId) return;
            if (resp.data) {
                applications = resp.data.data.applications;
                total = resp.data.data.total;
                revealInBatches();
            } else {
                toast.error("Failed to load applications", { description: errorMessage(resp.error) });
            }
        } catch (e) {
            if (id === loadId) toast.error("Failed to load applications", { description: errorMessage(e) });
        } finally {
            if (id === loadId) loading = searching = false;
        }
    }

    function search(delay: number) {
        clearTimeout(searchTimer);
        searchTimer = setTimeout(() => {
            if (query === searchText.trim()) return;
            query = searchText.trim();
            searching = true;
        }, delay);
    }
    onDestroy(() => clearTimeout(searchTimer));

    function clearSearch() {
        searchText = "";
        search(0);
    }

    function revealInBatches() {
        const run = ++revealRun;
        revealed = REVEAL_BATCH;
        const step = () => {
            if (run !== revealRun || revealed >= applications.length) return;
            revealed += REVEAL_BATCH;
            requestAnimationFrame(step);
        };
        requestAnimationFrame(step);
    }

    async function updateStatus(app: Application, status: Status) {
        const { id } = app;
        const { name } = getPlayer(app);
        processingId = id;
        try {
            const resp = await updateJoinApplicationStatus({ path: { id }, body: { status } });
            if (resp.data) {
                // The update response omits the joined Discord profile fields; keep the existing ones.
                applications = applications.map((a) => (a.id === id ? { ...a, ...resp.data.data.application } : a));
                toast.success(status === "pending" ? `${name} is back to pending` : `${name} ${status}`, {
                    description: details(app.cocAccountTag, app.discordUsername),
                });
                if (statusFilter !== "all" && status !== statusFilter) {
                    applications = applications.filter((a) => a.id !== id);
                    total = Math.max(0, total - 1);
                }
            } else {
                toast.error(`Couldn't update the application from ${name}`, { description: errorMessage(resp.error) });
            }
        } catch (e) {
            toast.error(`Couldn't update the application from ${name}`, { description: errorMessage(e) });
        } finally {
            processingId = null;
        }
    }

    function requestDelete(app: Application) {
        deleteTarget = app;
        deleteOpen = true;
    }

    async function deleteApplication(app: Application) {
        const { id } = app;
        const { name } = getPlayer(app);
        processingId = id;
        try {
            const resp = await deleteJoinApplication({ path: { id } });
            if (resp.data) {
                applications = applications.filter((a) => a.id !== id);
                total = Math.max(0, total - 1);
                toast.success(`Application from ${name} deleted`, { description: details(app.cocAccountTag, app.discordUsername) });
            } else {
                toast.error(`Couldn't delete the application from ${name}`, { description: errorMessage(resp.error) });
            }
        } catch (e) {
            toast.error(`Couldn't delete the application from ${name}`, { description: errorMessage(e) });
        } finally {
            processingId = null;
        }
    }

    async function clearAccepted() {
        clearingAccepted = true;
        try {
            const resp = await clearAcceptedJoinApplications({});
            if (resp.data) {
                toast.success(`Cleared ${resp.data.data.deleted} accepted application${resp.data.data.deleted === 1 ? "" : "s"}`);
                await load();
            } else {
                toast.error("Failed to clear accepted applications", { description: errorMessage(resp.error) });
            }
        } catch (e) {
            toast.error("Failed to clear accepted applications", { description: errorMessage(e) });
        } finally {
            clearingAccepted = false;
        }
    }

    $effect(() => {
        statusFilter; // track
        query; // track
        untrack(load);
    });

    function getPlayer(app: Application) {
        const p = app.cocAccountData as any;
        return {
            name: (p?.name ?? app.cocAccountTag) as string,
            townHall: p?.townHallLevel ?? null,
            builderHall: p?.builderHallLevel ?? null,
            trophies: p?.trophies ?? null,
            warStars: p?.warStars ?? null,
            expLevel: p?.expLevel ?? null,
            donations: p?.achievements?.find((a: any) => a.name === "Friend in Need")?.value ?? null,
            clan: p?.clan?.name as string | undefined,
            clanBadge: p?.clan?.badgeUrls?.small as string | undefined,
            league: p?.leagueTier?.name as string | undefined,
            leagueIcon: p?.leagueTier?.iconUrls?.small as string | undefined,
        };
    }

    const fmt = (n: number | null) => (n != null ? n.toLocaleString() : "-");

    const STATUS_BADGE: Record<Status, { label: string; variant: "amber" | "green" | "red" }> = {
        pending: { label: "Pending", variant: "amber" },
        accepted: { label: "Accepted", variant: "green" },
        rejected: { label: "Rejected", variant: "red" },
    };
</script>

<Seo title="Join Applications" description="Review pending clan join applications" />

{#snippet stat(label: string, value: string)}
    <div class="flex min-w-0 flex-col">
        <dd class="truncate text-sm font-medium text-taupe-100 tabular-nums">{value}</dd>
        <dt class="order-last truncate text-xs text-taupe-400">{label}</dt>
    </div>
{/snippet}

<div class="flex size-full flex-col gap-4">
    <PageHeader
        title="Join Applications"
        subtitleLoading={loading && !searching}
        subtitle="{total} {statusFilter === 'all' ? '' : `${statusFilter} `}application{total === 1 ? '' : 's'}{query ? ' found' : ''}"
    >
        {#snippet actions()}
            <Input
                type="search"
                placeholder="Search applications"
                aria-label="Search by player, tag, clan or Discord name"
                bind:value={searchText}
                oninput={() => search(300)}
                onchange={() => search(0)}
                class="min-w-36 flex-1 @4xl:max-w-80"
            />
            {#if data.canDelete}
                <ActionMenu
                    label="More actions"
                    class="size-10 rounded-2xl bg-taupe-800 hover:bg-taupe-700 data-[state=open]:bg-taupe-700"
                    items={[
                        {
                            value: "clear",
                            label: clearingAccepted ? "Clearing accepted…" : "Clear accepted",
                            icon: SolarTrashBinTrash,
                            tone: "danger",
                            disabled: clearingAccepted,
                        },
                    ]}
                    onSelect={() => (clearOpen = true)}
                />
            {/if}
        {/snippet}
    </PageHeader>

    <FilterChips label="Filter by status">
        {#each STATUS_FILTERS as { key, label, tone } (key)}
            <FilterChip {label} {tone} active={statusFilter === key} onclick={() => (statusFilter = key)} />
        {/each}
    </FilterChips>

    {#if loading && (!searching || applications.length === 0)}
        <div class="card-grid gap-3" aria-busy="true">
            {#each { length: 6 }, i (i)}
                <div class="flex flex-col gap-4 rounded-3xl bg-taupe-900 p-4">
                    <div class="flex items-center gap-3">
                        <div class="size-12 shrink-0 skeleton rounded-2xl"></div>
                        <div class="flex min-w-0 flex-1 flex-col">
                            <div class="flex h-6 items-center"><div class="h-4 w-36 max-w-full skeleton"></div></div>
                            <div class="flex h-4 items-center"><div class="h-3 w-24 skeleton"></div></div>
                        </div>
                    </div>
                    <div class="grid grid-cols-[1fr_1fr_0.75fr_1.25fr] gap-3">
                        {#each { length: 4 }, j (j)}
                            <div class="flex flex-col">
                                <div class="flex h-5 items-center"><div class="h-3.5 w-10 skeleton"></div></div>
                                <div class="flex h-4 items-center"><div class="h-3 w-12 skeleton"></div></div>
                            </div>
                        {/each}
                    </div>
                    <div class="flex gap-1.5">
                        <div class="h-5 w-28 skeleton rounded-lg"></div>
                        <div class="h-5 w-32 skeleton rounded-lg"></div>
                    </div>
                    <div class="flex items-center gap-3">
                        <div class="size-9 shrink-0 skeleton rounded-full"></div>
                        <div class="flex flex-1 flex-col">
                            <div class="flex h-5 items-center"><div class="h-3.5 w-24 skeleton"></div></div>
                            <div class="flex h-4 items-center"><div class="h-3 w-36 skeleton"></div></div>
                        </div>
                    </div>
                    <div class="flex gap-2">
                        <div class="h-10 flex-1 skeleton rounded-2xl"></div>
                        <div class="h-10 flex-1 skeleton rounded-2xl"></div>
                    </div>
                </div>
            {/each}
        </div>
    {:else if applications.length === 0 && query}
        <EmptyState
            icon={SolarInboxLine}
            title={statusFilter === "all" ? "No applications match" : `No ${statusFilter} applications match`}
            text={statusFilter === "all" ? undefined : "They may have another status."}
        >
            {#if statusFilter !== "all"}<Button onclick={() => (statusFilter = "all")}>Search all statuses</Button>{/if}
            <Button variant="ghost" onclick={clearSearch}>Clear search</Button>
        </EmptyState>
    {:else if applications.length === 0}
        <EmptyState
            icon={SolarInboxLine}
            title={statusFilter === "all" ? "No applications" : `No ${statusFilter} applications`}
            text={statusFilter === "pending" ? "You're all caught up." : undefined}
        />
    {:else}
        <div class={cn("card-grid gap-3 transition-opacity duration-200", searching && "opacity-60")}>
            {#each shownApplications as app, i (app.id)}
                {const p = $derived(getPlayer(app))}
                {const busy = $derived(processingId === app.id)}
                <article
                    class="stagger-card flex min-w-0 flex-col gap-4 rounded-3xl bg-taupe-900 p-4 [contain-intrinsic-size:auto_244px] [content-visibility:auto]"
                    style="--i:{i}"
                >
                    <div class="flex min-h-12 items-start gap-3">
                        {#if p.townHall}
                            <div class="shrink-0" data-tip="Town Hall {p.townHall}"><TownHall level={p.townHall} class="size-12" /></div>
                        {/if}
                        <div class="flex min-w-0 flex-1 flex-col">
                            <h2 class="truncate font-semibold text-taupe-50">{p.name}</h2>
                            <CopyTag value={app.cocAccountTag} />
                        </div>
                        {#if statusFilter === "all"}
                            {const status = $derived(STATUS_BADGE[app.status])}
                            <Badge variant={status.variant} content={status.label} />
                        {/if}
                        <Button
                            size="icon"
                            variant="ghost"
                            class="-mt-1 text-taupe-400"
                            href="https://cc.fwafarm.com/cc_n/member.php?tag={app.cocAccountTag.replace('#', '')}"
                            target="_blank"
                            rel="noreferrer"
                            aria-label="CC info for {p.name}"
                            data-tip="CC info"
                        >
                            <SolarSquareArrowRightUp />
                        </Button>
                        {#if data.canDelete}
                            <Button
                                size="icon"
                                variant="ghost-danger"
                                class="-mt-1 -ml-3 text-taupe-400 hover:text-red-400"
                                disabled={busy}
                                aria-label="Delete the application from {p.name}"
                                data-tip="Delete"
                                onclick={() => requestDelete(app)}
                            >
                                <SolarTrashBinTrash />
                            </Button>
                        {/if}
                    </div>

                    <dl class="grid grid-cols-[1fr_1fr_0.75fr_1.25fr] gap-3">
                        {@render stat("Trophies", fmt(p.trophies))}
                        {@render stat("War stars", fmt(p.warStars))}
                        {@render stat("Level", fmt(p.expLevel))}
                        {@render stat("Donated", fmt(p.donations))}
                    </dl>

                    <div class="flex min-h-5 gap-1.5">
                        {#if p.clan}
                            <span class="flex min-w-0" data-tip={p.clan}>
                                <Badge variant="ghost" content={p.clan} icon={p.clanBadge} iconSize="size-4" class="min-w-0 shrink" />
                            </span>
                        {/if}
                        {#if p.league}<Badge variant="ghost" content={p.league} icon={p.leagueIcon} iconSize="size-4" />{/if}
                        {#if p.builderHall != null}
                            <span class="shrink-0" data-tip="Builder Hall {p.builderHall}">
                                <Badge variant="ghost" content="BH {p.builderHall}" />
                            </span>
                        {/if}
                    </div>

                    <div class="flex items-center gap-3" data-avatar-host>
                        <Avatar
                            src={app.image}
                            discordId={app.discordUserId}
                            role={(app.discordRole as Role) || "unverified"}
                            size="xs"
                            class="size-9"
                        />
                        <div class="flex min-w-0 flex-1 flex-col">
                            <span class="truncate text-sm font-medium text-taupe-100">{app.discordUsername || "Unknown"}</span>
                            <span class="flex min-w-0 items-center justify-between gap-2">
                                <CopyTag value={app.discordUserId} />
                                <time class="shrink-0 text-xs text-taupe-500" data-tip="Applied {formatDateTime(app.createdAt)}">
                                    {formatRelativeTime(app.createdAt)}
                                </time>
                            </span>
                        </div>
                    </div>

                    <div class="mt-auto flex gap-2">
                        {#if app.status === "pending"}
                            <Button variant="success" class="flex-1" disabled={busy} onclick={() => updateStatus(app, "accepted")}>
                                {#if busy}<Spinner class="size-5" />{:else}<SolarCheck class="size-5" />{/if}Accept
                            </Button>
                            <Button variant="danger" class="flex-1" disabled={busy} onclick={() => updateStatus(app, "rejected")}>
                                <SolarClose class="size-5" />Reject
                            </Button>
                        {:else}
                            <Button class="flex-1" disabled={busy} onclick={() => updateStatus(app, "pending")}>
                                {#if busy}<Spinner class="size-5" />{:else}<SolarUndoLeft class="size-5" />{/if}Move back to pending
                            </Button>
                        {/if}
                    </div>
                </article>
            {/each}
        </div>
    {/if}
</div>

<ConfirmationDialog
    bind:open={clearOpen}
    title="Clear accepted applications?"
    description="Every accepted application is deleted permanently. This cannot be undone."
    confirmText="Clear accepted"
    tone="danger"
    onConfirm={clearAccepted}
/>

<ConfirmationDialog
    bind:open={deleteOpen}
    title="Delete application?"
    description={deleteTarget
        ? `The application from ${getPlayer(deleteTarget).name} (${deleteTarget.cocAccountTag}) is deleted permanently. This cannot be undone.`
        : ""}
    confirmText="Delete"
    tone="danger"
    onConfirm={() => deleteTarget && deleteApplication(deleteTarget)}
/>
