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
    import EmptyState from "#lib/components/ui/EmptyState.svelte";
    import Input from "#lib/components/ui/Input.svelte";
    import PageHeader from "#lib/components/ui/PageHeader.svelte";
    import Seo from "#lib/components/ui/Seo.svelte";
    import UserPanel from "#lib/components/UserPanel.svelte";
    import { jobs } from "#lib/jobs.svelte.js";
    import { toast } from "#lib/toast.js";
    import { errorMessage } from "#lib/utils.js";
    import { warLeagueUrl } from "#lib/utils/game.js";
    import { fetchRoster, type Roster } from "#lib/utils/roster.js";
    import { createAdminCwlClan, deleteAdminCwlClan, dmCwlClanMissing, getAdminCwlClans } from "@repo/clashofclans-client";
    import { SvelteSet } from "svelte/reactivity";
    import SolarAdd from "~icons/solar/add-linear";
    import SolarClose from "~icons/solar/close-linear";
    import SolarShield from "~icons/solar/shield-bold-duotone";
    import ClanCard from "./ClanCard.svelte";
    import ClanDetails from "./ClanDetails.svelte";
    import { dmKey, type CwlClan } from "./clans";
    import { reportDms } from "./dms";

    type LeagueTier = { key: string; label: string; variant: "red" | "purple" | "blue" | "amber" | "orange" | "ghost"; order: number };

    const LEAGUE_TIERS: LeagueTier[] = [
        { key: "legend", label: "Legend", variant: "purple", order: 8 },
        { key: "titan", label: "Titan", variant: "amber", order: 7 },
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
        // A league missing from this list gets its own bucket and is assumed to outrank the rest.
        const label = name.split(" ")[0];
        return { key: label.toLowerCase(), label, variant: "ghost", order: 9 };
    }

    function tierImage({ key, label, order }: LeagueTier) {
        if (order === 9) return null;
        return warLeagueUrl(key === "unranked" ? label : key === "legend" ? "Legend League" : `${label} League I`);
    }

    function leagueDivision(league: string): number {
        const last = (league || "").trim().split(" ").at(-1) ?? "";
        return DIVISIONS[last.toUpperCase()] ?? 0;
    }

    let clans = $state<CwlClan[]>([]);
    let seasonName = $state<string | null>(null);
    let rosters = $state.raw<Record<string, Roster>>({});
    let loading = $state(true);
    let removing = $state<string | null>(null);
    let searchText = $state("");
    let leagueFilter = $state("all");

    let clanSidebar: SidePanel | null = $state(null);
    let detailsPanel = $state<SidePanel>();
    let userPanel = $state<UserPanel>();
    let opened = $state.raw<CwlClan | null>(null);
    const details = $derived(clans.find((clan) => clan.cocClanTag === opened?.cocClanTag) ?? opened);

    function openClan(clan: CwlClan) {
        const { cocClanTag: tag } = clan;
        opened = clan;
        detailsPanel?.open(tag);
        if (clan.placed.length && Date.now() - (checkedAt.get(tag) ?? 0) > RECHECK_MS) void loadRoster(tag);
    }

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
            if (!clan.placed.length) continue;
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

    const unusedClans = $derived(
        filteredClans
            .filter((clan) => !clan.placed.length)
            .map((clan) => ({ clan, tier: leagueTier(clan.cocClanLeague).order, division: leagueDivision(clan.cocClanLeague) }))
            .sort((a, b) => b.tier - a.tier || a.division - b.division || a.clan.cocClanName.localeCompare(b.clan.cocClanName))
            .map(({ clan }) => clan),
    );

    $effect(() => {
        if (leagueFilter !== "all" && !tierCounts.some((tier) => tier.key === leagueFilter)) leagueFilter = "all";
    });

    // The server keeps the game's answer for about this long, so asking sooner gets the same one.
    const RECHECK_MS = 60_000;
    const checking = new SvelteSet<string>();
    const checkedAt = new Map<string, number>();

    async function loadRoster(tag: string) {
        if (checking.has(tag)) return;
        checking.add(tag);
        if (!rosters[tag]?.ok) {
            const { [tag]: _failed, ...rest } = rosters;
            rosters = rest;
        }
        const roster = await fetchRoster(tag);
        checking.delete(tag);
        if (roster.ok) checkedAt.set(tag, Date.now());
        else if (rosters[tag]) return void toast.error("Couldn't check who joined", { description: "You're still seeing the last check" });
        rosters = { ...rosters, [tag]: roster };
    }

    async function refresh(tag: string) {
        await Promise.all([load(), loadRoster(tag)]);
    }

    function dmMissing({ cocClanTag: tag, cocClanName }: CwlClan, again: boolean, player?: CwlClan["placed"][number]) {
        const label = player ? `Sending a DM to ${player.owner.name}` : `Sending DMs for ${cocClanName}`;
        jobs.start(dmKey(tag, player?.owner.discordId), label, async () => {
            try {
                const resp = await dmCwlClanMissing({ path: { tag }, body: { again, accountTags: player && [player.tag] } });
                if (!resp.data) return void toast.error("No DM sent", { description: errorMessage(resp.error) });
                const { people } = resp.data.data;
                if (!people.length) {
                    toast.info("No DM sent", { description: `${player ? `${player.owner.name} has` : "Everyone has"} joined, or CWL has started` });
                    return void loadRoster(tag);
                }
                const dmAt = new Map(people.map((p) => [p.discordId, p.dmAt]));
                clans = clans.map((clan) =>
                    clan.cocClanTag === tag
                        ? { ...clan, placed: clan.placed.map((p) => ({ ...p, dmAt: dmAt.get(p.owner.discordId) ?? p.dmAt })) }
                        : clan,
                );
                reportDms(people);
            } catch (e) {
                toast.error("Couldn't confirm the DMs", { description: errorMessage(e) });
            }
        });
    }

    async function load() {
        try {
            const resp = await getAdminCwlClans({});
            if (resp.data) {
                ({ clans, seasonName } = resp.data.data);
                for (const clan of clans) if (clan.placed.length && !(clan.cocClanTag in rosters)) void loadRoster(clan.cocClanTag);
            } else {
                toast.error("Failed to load CWL clans", { description: errorMessage(resp.error) });
            }
        } catch (e) {
            toast.error("Failed to load CWL clans", { description: errorMessage(e) });
        } finally {
            loading = false;
        }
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

    async function removeClan({ cocClanTag: tag, cocClanName }: (typeof clans)[number]) {
        const name = cocClanName ?? tag;
        removing = tag;
        try {
            const resp = await deleteAdminCwlClan({ path: { tag } });
            if (resp.data) {
                if (detailsPanel?.isOpenFor(tag)) detailsPanel.close();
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
    <PageHeader
        title="CWL Clans"
        subtitle="Add or remove the clans available for Clan War League assignments. Leagues stay up to date by themselves."
    >
        {#snippet actions()}
            {#if loading}
                <div class="h-10 min-w-36 flex-1 skeleton rounded-2xl @4xl:max-w-80"></div>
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
                    image={tierImage(tier)}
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
                                    <div class="h-6 w-16 shrink-0 skeleton"></div>
                                </div>
                                <div class="flex flex-col gap-2">
                                    <div class="h-1.5 skeleton rounded-full"></div>
                                    <div class="flex h-4 items-center"><div class="h-3 w-36 skeleton"></div></div>
                                </div>
                                <div class="flex h-7 items-center"><div class="h-5 w-28 skeleton"></div></div>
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
                            <ClanCard
                                {clan}
                                roster={rosters[clan.cocClanTag]}
                                index={group.startIndex + i}
                                onOpen={() => openClan(clan)}
                                onRetry={() => loadRoster(clan.cocClanTag)}
                            />
                        {/each}
                    </div>
                </section>
            {/each}
            {#if unusedClans.length}
                <section class="flex flex-col gap-4">
                    <div class="flex h-7 items-center gap-2">
                        <h2 class="truncate text-sm font-semibold text-taupe-200">{seasonName ? "Nobody placed yet" : "All clans"}</h2>
                        <Badge variant="ghost" content={String(unusedClans.length)} />
                    </div>
                    <div class="card-grid gap-2 [--card-min:14rem]">
                        {#each unusedClans as clan (clan.cocClanTag)}
                            <button
                                type="button"
                                class="tap flex min-w-0 items-center gap-2.5 rounded-2xl bg-taupe-900 p-2.5 text-left outline-none hover:bg-taupe-800 focus-visible:ring-2 focus-visible:ring-taupe-400/70"
                                onclick={() => openClan(clan)}
                            >
                                <ClanBadge src={clan.cocClanBadge} class="size-8" />
                                <span class="flex min-w-0 flex-1 flex-col">
                                    <span class="truncate text-sm font-medium text-taupe-100">{clan.cocClanName}</span>
                                    <span class="truncate text-xs text-taupe-400">{clan.cocClanLeague || UNRANKED.label}</span>
                                </span>
                                <LeagueBadge league={clan.cocClanLeague || UNRANKED.label} class="size-6" />
                            </button>
                        {/each}
                    </div>
                </section>
            {/if}
        </div>
    {/if}
</div>

<SidePanel bind:this={clanSidebar} title="Add CWL clan" description="Once added, it can be assigned CWL applications.">
    <CwlClanFormSidebar onSubmit={createClan} onCancel={() => clanSidebar?.close()} />
</SidePanel>

<SidePanel bind:this={detailsPanel} title={details?.cocClanName}>
    {#snippet lead()}<ClanBadge src={details?.cocClanBadge} class="size-12" />{/snippet}
    {#snippet sub()}{#if details}<CopyTag value={details.cocClanTag} />{/if}{/snippet}
    {#if details}
        {const clan = $derived(details)}
        <ClanDetails
            {clan}
            {clans}
            roster={rosters[clan.cocClanTag]}
            removing={removing === clan.cocClanTag}
            checking={checking.has(clan.cocClanTag)}
            onRefresh={() => refresh(clan.cocClanTag)}
            onDm={(again, player) => dmMissing(clan, again, player)}
            onOpenUser={(id) => userPanel?.open(id)}
            onRemove={() => removeClan(clan)}
        />
    {/if}
</SidePanel>

<UserPanel bind:this={userPanel} />
