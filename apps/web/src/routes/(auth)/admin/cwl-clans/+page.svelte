<script lang="ts">
    import ClanBadge from "#lib/components/ClanBadge.svelte";
    import CwlClanFormSidebar from "#lib/components/CwlClanFormSidebar.svelte";
    import CopyTag from "#lib/components/grid/CopyTag.svelte";
    import FilterChip from "#lib/components/grid/FilterChip.svelte";
    import FilterChips from "#lib/components/grid/FilterChips.svelte";
    import LeagueBadge from "#lib/components/LeagueBadge.svelte";
    import SidePanel from "#lib/components/shell/SidePanel.svelte";
    import Badge from "#lib/components/ui/Badge.svelte";
    import Button from "#lib/components/ui/Button.svelte";
    import ConfirmationDialog from "#lib/components/ui/ConfirmationDialog.svelte";
    import EmptyState from "#lib/components/ui/EmptyState.svelte";
    import Input from "#lib/components/ui/Input.svelte";
    import PageHeader from "#lib/components/ui/PageHeader.svelte";
    import Seo from "#lib/components/ui/Seo.svelte";
    import Spinner from "#lib/components/ui/Spinner.svelte";
    import TownHall from "#lib/components/ui/TownHall.svelte";
    import { jobs } from "#lib/jobs.svelte.js";
    import { toast } from "#lib/toast.js";
    import { cn, errorMessage } from "#lib/utils.js";
    import { cwlWarSize, warLeagueUrl } from "#lib/utils/game.js";
    import {
        createAdminCwlClan,
        deleteAdminCwlClan,
        getAdminCwlClans,
        syncAdminCwlClanLeagues,
        type GetAdminCwlClansResponse,
    } from "@repo/clashofclans-client";
    import SolarAdd from "~icons/solar/add-linear";
    import SolarClose from "~icons/solar/close-linear";
    import SolarRefresh from "~icons/solar/refresh-linear";
    import SolarShield from "~icons/solar/shield-bold-duotone";
    import SolarTrashBinTrash from "~icons/solar/trash-bin-trash-bold-duotone";
    import ClanLeader from "./ClanLeader.svelte";
    import OtherTownHalls from "./OtherTownHalls.svelte";

    type CwlClan = GetAdminCwlClansResponse["data"]["clans"][number];
    type LeagueTier = { key: string; label: string; variant: "red" | "purple" | "blue" | "amber" | "orange" | "ghost"; order: number };

    const LEAGUE_TIERS: LeagueTier[] = [
        { key: "champion", label: "Champion", variant: "red", order: 6 },
        { key: "master", label: "Master", variant: "ghost", order: 5 },
        { key: "crystal", label: "Crystal", variant: "purple", order: 4 },
        { key: "gold", label: "Gold", variant: "amber", order: 3 },
        { key: "silver", label: "Silver", variant: "ghost", order: 2 },
        { key: "bronze", label: "Bronze", variant: "orange", order: 1 },
    ];
    const UNRANKED: LeagueTier = { key: "unranked", label: "Unranked", variant: "ghost", order: 0 };

    // Leagues come from the CoC API as "<Tier> League <I|II|III>", I being the strongest division.
    const DIVISIONS: Record<string, number> = { I: 1, II: 2, III: 3 };

    function leagueTier(league: string): LeagueTier {
        const name = (league || "").trim();
        const known = LEAGUE_TIERS.find((tier) => name.toLowerCase().includes(tier.key));
        if (known) return known;
        if (!name || name.toLowerCase().startsWith("unranked")) return UNRANKED;
        // A league missing from this list gets its own bucket and is assumed to outrank Champion.
        const label = name.split(" ")[0];
        return { key: label.toLowerCase(), label, variant: "ghost", order: 7 };
    }

    function leagueDivision(league: string): number {
        const last = (league || "").trim().split(" ").at(-1) ?? "";
        return DIVISIONS[last.toUpperCase()] ?? 0;
    }

    let clans = $state<CwlClan[]>([]);
    let seasonName = $state<string | null>(null);
    let loading = $state(true);
    let syncing = $derived(jobs.running("cwl-clans:sync"));
    let removing = $state<string | null>(null);
    let searchText = $state("");
    let leagueFilter = $state("all");

    let clanSidebar: SidePanel | null = $state(null);

    let filteredClans = $derived(
        clans.filter((clan) => {
            if (leagueFilter !== "all" && leagueTier(clan.cocClanLeague).key !== leagueFilter) return false;
            const query = searchText.toLowerCase();
            return (
                clan.cocClanName.toLowerCase().includes(query) ||
                clan.cocClanTag.toLowerCase().includes(query) ||
                clan.cocClanLeague.toLowerCase().includes(query) ||
                clan.cocClanLeader.toLowerCase().includes(query) ||
                clan.leader?.name.toLowerCase().includes(query)
            );
        }),
    );

    let tierCounts = $derived.by(() => {
        const tiers = new Map<string, LeagueTier & { count: number }>();
        for (const clan of clans) {
            const tier = leagueTier(clan.cocClanLeague);
            const seen = tiers.get(tier.key);
            if (seen) seen.count++;
            else tiers.set(tier.key, { ...tier, count: 1 });
        }
        return [...tiers.values()].sort((a, b) => b.order - a.order);
    });

    let groupedClans = $derived.by(() => {
        const groups = new Map<string, CwlClan[]>();
        for (const clan of filteredClans) {
            const league = clan.cocClanLeague || UNRANKED.label;
            const group = groups.get(league);
            if (group) group.push(clan);
            else groups.set(league, [clan]);
        }
        const sorted = [...groups.entries()]
            .map(([league, group]) => ({
                league,
                tier: leagueTier(league),
                division: leagueDivision(league),
                clans: [...group].sort((a, b) => a.cocClanName.localeCompare(b.cocClanName)),
            }))
            .sort((a, b) => b.tier.order - a.tier.order || a.division - b.division || a.league.localeCompare(b.league));

        let offset = 0;
        return sorted.map((group) => {
            const startIndex = offset;
            offset += group.clans.length;
            return { ...group, startIndex };
        });
    });

    $effect(() => {
        if (leagueFilter !== "all" && !tierCounts.some((tier) => tier.key === leagueFilter)) leagueFilter = "all";
    });

    async function load() {
        try {
            const resp = await getAdminCwlClans({});
            if (resp.data) {
                ({ clans, seasonName } = resp.data.data);
            } else {
                toast.error("Failed to load CWL clans", { description: errorMessage(resp.error) });
            }
        } catch (e) {
            toast.error("Failed to load CWL clans", { description: errorMessage(e) });
        } finally {
            loading = false;
        }
    }

    jobs.onResult<boolean | undefined>("cwl-clans:sync", (synced) => {
        if (synced) void load();
    });

    function syncLeagues() {
        jobs.start("cwl-clans:sync", "Syncing leagues", async () => {
            try {
                const resp = await syncAdminCwlClanLeagues({});
                if (!resp.data) {
                    toast.error("Failed to sync leagues", { description: errorMessage(resp.error) });
                    return;
                }
                const { updated, unchanged, failed } = resp.data.data;
                toast.success(`Leagues synced: ${updated} updated, ${unchanged} unchanged${failed ? `, ${failed} failed` : ""}`);
                return true;
            } catch (e) {
                toast.error("Failed to sync leagues", { description: errorMessage(e) });
            }
        });
    }

    async function createClan(cocClanTag: string) {
        try {
            const resp = await createAdminCwlClan({ body: { cocClanTag } });
            if (!resp.data) return errorMessage(resp.error) ?? "Failed to add CWL clan";
            const { clan } = resp.data.data;
            await load();
            clanSidebar?.close();
            toast.success(`${clan.cocClanName ?? clan.cocClanTag} added to the CWL clans`);
        } catch (e) {
            return errorMessage(e) ?? "Failed to add CWL clan";
        }
    }

    const SHOWN_LEVELS = 2;

    async function removeClan({ cocClanTag: tag, cocClanName }: (typeof clans)[number]) {
        const name = cocClanName ?? tag;
        removing = tag;
        try {
            const resp = await deleteAdminCwlClan({ path: { tag } });
            if (resp.data) {
                clans = clans.filter((c) => c.cocClanTag !== tag);
                toast.success(`${name} removed from the CWL clans`);
            } else {
                toast.error(`Couldn't remove ${name}`, { description: errorMessage(resp.error) });
            }
        } catch (e) {
            toast.error(`Couldn't remove ${name}`, { description: errorMessage(e) });
        } finally {
            removing = null;
        }
    }

    load();
</script>

<Seo title="CWL Clans" description="Add or remove CWL clans" />

<div class="flex size-full flex-col gap-4">
    <PageHeader title="CWL Clans" subtitle="Add or remove the clans available for Clan War League assignments.">
        {#snippet actions()}
            {#if loading}
                <div class="h-10 min-w-36 flex-1 skeleton rounded-2xl @4xl:max-w-80"></div>
                <div class="size-10 shrink-0 skeleton rounded-2xl"></div>
                <div class="h-10 w-28 shrink-0 skeleton rounded-2xl"></div>
            {:else}
                {#if clans.length > 0}
                    <Input
                        type="search"
                        placeholder="Search clans"
                        aria-label="Search by clan name, tag, league or leader"
                        bind:value={searchText}
                        class="min-w-36 flex-1 @4xl:max-w-80"
                    />
                {/if}
                <Button
                    variant="base"
                    size="icon"
                    onclick={syncLeagues}
                    disabled={syncing || clans.length === 0}
                    aria-label="Sync leagues"
                    tooltip="Fetch the latest leagues from Clash of Clans"
                    tooltipPlacement="bottom"
                >
                    {#if syncing}<Spinner />{:else}<SolarRefresh />{/if}
                </Button>
                <Button variant="success" onclick={() => clanSidebar?.open("add")} class="shrink-0"><SolarAdd class="size-5" />Add clan</Button>
            {/if}
        {/snippet}
    </PageHeader>

    {#if loading}
        <div class="flex items-center gap-2" aria-hidden="true">
            {#each [28, 26, 24] as width, i (i)}
                <div class="h-8 shrink-0 skeleton rounded-xl" style:width="{width * 0.25}rem"></div>
            {/each}
        </div>
    {:else if tierCounts.length > 1}
        <FilterChips label="Filter by league">
            {#each tierCounts as tier (tier.key)}
                <FilterChip
                    label={tier.label}
                    count={tier.count}
                    tone={tier.variant}
                    icon={SolarShield}
                    image={tier.order === 7 ? null : warLeagueUrl(tier.order === 0 ? tier.label : `${tier.label} League I`)}
                    active={leagueFilter === tier.key}
                    onclick={() => (leagueFilter = leagueFilter === tier.key ? "all" : tier.key)}
                />
            {/each}
        </FilterChips>
    {/if}

    {#if loading}
        <div class="flex flex-col gap-6" aria-busy="true">
            {#each [4, 3, 4] as count, g (g)}
                <section class="flex flex-col gap-4">
                    <div class="flex h-7 items-center gap-2">
                        <div class="size-7 skeleton rounded-md"></div>
                        <div class="h-3.5 w-28 skeleton"></div>
                        <div class="h-5 w-6 skeleton rounded-full"></div>
                    </div>
                    <div class="card-grid gap-3 [--card-min:19rem]">
                        {#each { length: count }, i (i)}
                            <div class="flex flex-col gap-3.5 overflow-hidden rounded-3xl bg-taupe-900 p-4">
                                <div class="flex items-center gap-3">
                                    <div class="size-12 shrink-0 skeleton rounded-2xl"></div>
                                    <div class="flex min-w-0 flex-1 flex-col">
                                        <div class="flex h-6 items-center"><div class="h-4 w-32 skeleton"></div></div>
                                        <div class="flex h-4 items-center"><div class="h-3 w-20 skeleton"></div></div>
                                    </div>
                                    <div class="size-10 shrink-0 skeleton rounded-2xl"></div>
                                </div>
                                <div class="flex flex-col gap-2">
                                    <div class="flex h-7 items-center justify-between">
                                        <div class="h-3 w-28 skeleton"></div>
                                        <div class="h-3 w-16 skeleton"></div>
                                    </div>
                                    <div class="h-1.5 skeleton rounded-full"></div>
                                </div>
                                <div class="-mx-4 -mb-4 flex h-14 items-center gap-2.5 bg-taupe-800/50 px-4">
                                    <div class="size-8 shrink-0 skeleton rounded-lg"></div>
                                    <div class="mr-auto flex flex-col gap-2">
                                        <div class="h-3 w-20 skeleton"></div>
                                        <div class="h-2.5 w-10 skeleton"></div>
                                    </div>
                                    <div class="h-3 w-16 skeleton"></div>
                                    <div class="size-8 shrink-0 skeleton rounded-full"></div>
                                </div>
                            </div>
                        {/each}
                    </div>
                </section>
            {/each}
        </div>
    {:else if clans.length === 0}
        <EmptyState icon={SolarShield} title="No CWL clans yet" text="Add one to start placing sign-ups." />
    {:else if filteredClans.length === 0}
        <EmptyState
            icon={SolarShield}
            title="No clans match"
            text={leagueFilter !== "all" ? "Try another league or search." : "Try another search."}
        />
    {:else}
        <div class="flex flex-col gap-6">
            {#each groupedClans as group (group.league)}
                <section class="flex flex-col gap-4">
                    <div class="flex items-center gap-2">
                        <LeagueBadge league={group.league} />
                        <h2 class="truncate text-sm font-semibold text-taupe-200">{group.league}</h2>
                        <Badge variant={group.tier.variant} content={String(group.clans.length)} />
                    </div>
                    <div class="card-grid gap-3 [--card-min:19rem]">
                        {#each group.clans as clan, i (clan.cocClanTag)}
                            {const placed = $derived(clan.townHalls.reduce((n, t) => n + t.count, 0))}
                            {const warSize = $derived(cwlWarSize(placed))}
                            {const others = $derived(clan.townHalls.slice(SHOWN_LEVELS))}
                            <article
                                class="stagger-card flex min-w-0 flex-col gap-3.5 overflow-hidden rounded-3xl bg-taupe-900 p-4"
                                style="--i:{group.startIndex + i}"
                            >
                                <div class="flex items-center gap-3">
                                    <ClanBadge src={clan.cocClanBadge} class="size-12" />
                                    <div class="flex min-w-0 flex-1 flex-col">
                                        <h3 class="truncate font-semibold text-taupe-50">{clan.cocClanName}</h3>
                                        <CopyTag value={clan.cocClanTag} />
                                    </div>
                                    <ConfirmationDialog
                                        class="shrink-0"
                                        title="Remove CWL Clan"
                                        description={`Removing ${clan.cocClanName} (${clan.cocClanTag}) will also delete any CWL applications assigned to it for the season. This cannot be undone.`}
                                        confirmText="Remove"
                                        onConfirm={() => removeClan(clan)}
                                    >
                                        <Button
                                            variant="ghost-danger"
                                            size="icon"
                                            class="text-taupe-400 hover:text-red-400"
                                            disabled={removing === clan.cocClanTag}
                                            tooltip="Remove {clan.cocClanName}"
                                            tooltipPlacement="top"
                                        >
                                            {#if removing === clan.cocClanTag}
                                                <Spinner />
                                            {:else}
                                                <SolarTrashBinTrash />
                                            {/if}
                                        </Button>
                                    </ConfirmationDialog>
                                </div>

                                {#if seasonName}
                                    <div class="flex flex-col gap-2">
                                        <div class="flex h-7 items-center justify-between gap-3 text-xs tabular-nums">
                                            <div class="flex min-w-0 items-center gap-2 text-taupe-300">
                                                {#each clan.townHalls.slice(0, SHOWN_LEVELS) as { townHall, count } (townHall)}
                                                    <span
                                                        class="flex items-center gap-0.5"
                                                        data-tip="{count} at {townHall ? `Town Hall ${townHall}` : 'an unknown Town Hall'}"
                                                    >
                                                        <TownHall level={townHall} class="size-7" />{count}
                                                    </span>
                                                {:else}
                                                    <span class="truncate text-taupe-500">Nobody placed yet</span>
                                                {/each}
                                                {#if others.length}<OtherTownHalls townHalls={others} />{/if}
                                            </div>
                                            <span class="shrink-0 font-medium text-taupe-100">
                                                {placed} <span class="font-normal text-taupe-400">/ {warSize} placed</span>
                                            </span>
                                        </div>
                                        <div class="h-1.5 overflow-hidden rounded-full bg-taupe-800">
                                            <div
                                                class={cn(
                                                    "h-full rounded-full transition-[width,background-color] duration-300 ease-smooth",
                                                    placed >= warSize ? "bg-emerald-500" : "bg-sky-500",
                                                )}
                                                style:width="{Math.min(1, placed / warSize) * 100}%"
                                            ></div>
                                        </div>
                                    </div>
                                {/if}

                                <ClanLeader {clan} />
                            </article>
                        {/each}
                    </div>
                </section>
            {/each}
        </div>
    {/if}
</div>

<SidePanel bind:this={clanSidebar} title="Add CWL clan" description="Once added, it can be assigned CWL applications.">
    <CwlClanFormSidebar onSubmit={createClan} onCancel={() => clanSidebar?.close()} />
</SidePanel>
