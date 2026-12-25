<script lang="ts">
    import ClanFormSidebar, { type Clan, type ClanPayload } from "#lib/components/ClanFormSidebar.svelte";
    import SidePanel from "#lib/components/shell/SidePanel.svelte";
    import Button from "#lib/components/ui/Button.svelte";
    import Dialog from "#lib/components/ui/Dialog.svelte";
    import EmptyState from "#lib/components/ui/EmptyState.svelte";
    import Input from "#lib/components/ui/Input.svelte";
    import ListHeader from "#lib/components/ui/ListHeader.svelte";
    import PageHeader from "#lib/components/ui/PageHeader.svelte";
    import Select from "#lib/components/ui/Select.svelte";
    import Seo from "#lib/components/ui/Seo.svelte";
    import { toast } from "#lib/toast.js";
    import { cn, errorMessage } from "#lib/utils.js";
    import { page } from "$app/state";
    import {
        createAdminClan,
        deleteAdminClan,
        getAdminClans,
        getCocClan,
        updateAdminClan,
        type UpdateAdminClanData,
    } from "@repo/clashofclans-client";
    import { onMount } from "svelte";
    import SolarAdd from "~icons/solar/add-linear";
    import SolarRefresh from "~icons/solar/refresh-linear";
    import SolarShield from "~icons/solar/shield-bold-duotone";
    import ClanRow, { DETAILS, MAX_MEMBERS, ROW, type LiveClan } from "./ClanRow.svelte";

    type Sort = (a: Clan, b: Clan) => number;

    const clanName = (clan: Clan) => clan.cocClanName ?? clan.cocClanTag;
    const highest =
        (value: (clan: Clan) => number | null | undefined): Sort =>
        (a, b) =>
            (value(b) ?? -1) - (value(a) ?? -1);

    const SORTS: { value: string; label: string; compare: Sort }[] = [
        { value: "code", label: "Code A to Z", compare: (a, b) => a.cocClanCode.localeCompare(b.cocClanCode) },
        { value: "name", label: "Name A to Z", compare: (a, b) => clanName(a).localeCompare(clanName(b)) },
        { value: "open", label: "Most open spots", compare: highest((c) => live[c.cocClanTag] && MAX_MEMBERS - live[c.cocClanTag]!.members) },
        // A league's id follows its rank in game.
        { value: "league", label: "Highest league", compare: highest((c) => live[c.cocClanTag]?.warLeague?.id) },
        { value: "level", label: "Highest level", compare: highest((c) => c.cocClanLevel) },
    ];

    let clans = $state<Clan[]>([]);
    let loading = $state(true);
    let removing = $state<number | null>(null);
    let searchText = $state("");
    let sort = $state("code");
    let failed = $state(false);
    let live = $state<Record<string, LiveClan>>({});
    const shown = $derived.by(() => {
        const query = searchText.trim().toLowerCase();
        return clans
            .filter((c) => `${c.cocClanName ?? ""} ${c.cocClanTag} ${c.cocClanCode}`.toLowerCase().includes(query))
            .sort(SORTS.find((s) => s.value === sort)?.compare);
    });

    let clanSidebar: SidePanel | null = $state(null);
    let editing = $state.raw<Clan | null>(null);
    let hasEdits = () => false;
    let leaving = $state.raw<{ description: string; next: Clan | null } | null>(null);
    let leaveOpen = $state(false);

    async function loadLive(tags: string[]) {
        await Promise.all(
            tags.map(async (tag) => {
                try {
                    const resp = await getCocClan({ path: { tag } });
                    live[tag] = resp.data?.data.clan ?? null;
                } catch {
                    live[tag] = null;
                }
            }),
        );
    }

    async function load() {
        loading = true;
        failed = false;
        try {
            const resp = await getAdminClans({});
            if (resp.data) {
                clans = resp.data.data.clans;
                loadLive(clans.map((c) => c.cocClanTag));
            } else {
                failed = true;
                toast.error("Failed to load clans", { description: errorMessage(resp.error) });
            }
        } catch (e) {
            failed = true;
            toast.error("Failed to load clans", { description: errorMessage(e) });
        } finally {
            loading = false;
        }
    }

    const panelKey = (clan: Clan | null) => (clan ? String(clan.id) : "add");

    function show(clan: Clan | null) {
        editing = clan;
        clanSidebar?.open(panelKey(clan));
    }

    function openClan(clan: Clan | null) {
        if (clanSidebar?.isOpenFor(panelKey(clan))) return;
        if (clanSidebar?.isOpenFor(panelKey(editing)) && hasEdits()) {
            leaving = {
                description: editing ? `Your edits to ${clanName(editing)} aren't saved.` : "The clan you're adding isn't saved.",
                next: clan,
            };
            leaveOpen = true;
            return;
        }
        show(clan);
    }

    async function createClan(payload: ClanPayload) {
        try {
            const resp = await createAdminClan({ body: payload });
            if (!resp.data) return errorMessage(resp.error) ?? "Failed to add clan";
            const { clan } = resp.data.data;
            clans = [...clans, clan];
            loadLive([clan.cocClanTag]);
            clanSidebar?.close();
            toast.success(`Added ${clan.cocClanName ?? clan.cocClanTag}`);
        } catch (e) {
            return errorMessage(e) ?? "Failed to add clan";
        }
    }

    async function updateClan(original: Clan, payload: ClanPayload) {
        const changes = Object.fromEntries(Object.entries(payload).filter(([key, value]) => original[key as keyof Clan] !== value)) as NonNullable<
            UpdateAdminClanData["body"]
        >;
        if (Object.keys(changes).length === 0) {
            toast(`Nothing changed for ${original.cocClanName ?? original.cocClanTag}`);
            return;
        }
        try {
            const resp = await updateAdminClan({ path: { id: original.id }, body: changes });
            if (!resp.data) return errorMessage(resp.error) ?? "Failed to update clan";
            const { clan } = resp.data.data;
            clans = clans.map((c) => (c.id === original.id ? clan : c));
            if (!(clan.cocClanTag in live)) loadLive([clan.cocClanTag]);
            if (clanSidebar?.isOpenFor(String(original.id))) clanSidebar.close();
            toast.success(`Updated ${clan.cocClanName ?? clan.cocClanTag}`);
        } catch (e) {
            return errorMessage(e) ?? "Failed to update clan";
        }
    }

    async function removeClan(clan: Clan) {
        const name = clan.cocClanName ?? clan.cocClanTag;
        removing = clan.id;
        try {
            const resp = await deleteAdminClan({ path: { id: clan.id } });
            if (resp.data) {
                clans = clans.filter((c) => c.id !== clan.id);
                if (clanSidebar?.isOpenFor(String(clan.id))) clanSidebar.close();
                toast.success(`${name} removed`);
            } else {
                toast.error(`Couldn't remove ${name}`, { description: errorMessage(resp.error) });
            }
        } catch (e) {
            toast.error(`Couldn't remove ${name}`, { description: errorMessage(e) });
        } finally {
            removing = null;
        }
    }

    onMount(async () => {
        await load();
        const wanted = page.url.searchParams.get("clan");
        const clan = wanted && clans.find((c) => c.cocClanTag.toUpperCase() === `#${wanted}`.toUpperCase());
        if (clan) openClan(clan);
    });
</script>

<Seo title="Clans" description="Manage JPA clans" />

{#snippet rowSkeleton(i: number)}
    <div class={ROW}>
        <div class="flex items-center gap-3">
            <div class="grid size-9 shrink-0 place-items-center"><div class="size-8 skeleton rounded-xl"></div></div>
            <div class="flex flex-col">
                <div class="flex h-5 items-center"><div class="h-3.5 skeleton" style:width="{5 + ((i * 3) % 4)}rem"></div></div>
                <div class="flex h-4 items-center"><div class="h-3 w-28 skeleton"></div></div>
            </div>
        </div>
        <div class="flex flex-col gap-1.5">
            <div class="flex h-4 items-center"><div class="h-3 w-10 skeleton"></div></div>
            <div class="h-1 w-full skeleton rounded-full"></div>
        </div>
        <div class={DETAILS}>
            <div class="h-3 w-20 skeleton"></div>
            <div class="h-3 w-10 skeleton"></div>
            <div class="h-3 w-14 skeleton"></div>
            <div class="h-3 w-14 skeleton"></div>
        </div>
    </div>
{/snippet}

<div class="flex size-full flex-col">
    <PageHeader title="Clans" subtitleLoading={loading} subtitle="{clans.length} clan{clans.length === 1 ? '' : 's'}" class="p-4 pb-3 lg:p-6 lg:pb-3">
        {#snippet actions()}
            <Input
                type="search"
                placeholder="Search"
                aria-label="Search by clan name, tag or code"
                bind:value={searchText}
                class="min-w-28 flex-1 @4xl:max-w-80"
            />
            <Select aria-label="Sort by" options={SORTS} bind:value={sort} class="w-40 shrink-0 @lg:w-44" />
            <Button variant="success" class="px-2.5 @lg:px-4" aria-label="Add clan" onclick={() => openClan(null)} disabled={loading}>
                <SolarAdd class="size-5" /><span class="hidden @lg:inline">Add clan</span>
            </Button>
        {/snippet}
    </PageHeader>

    <div class="flex min-h-0 flex-1 scroll-pt-12 flex-col overflow-y-auto px-4 pb-4 [--bar-end:1.25rem] lg:px-6 lg:pb-6">
        {#if loading || shown.length > 0}
            <div class="@container shrink-0 rounded-3xl bg-taupe-900 p-1.5" aria-busy={loading}>
                <ListHeader row={ROW} class="hidden @4xl:block">
                    <span>Clan</span>
                    <span>Members</span>
                    <span>War league</span>
                    <span>Attacks</span>
                    <span>Donations</span>
                    <span>Clan games</span>
                </ListHeader>
                {#if loading}
                    {#each { length: 10 }, i (i)}{@render rowSkeleton(i)}{/each}
                {:else}
                    <ul aria-label="Clans">
                        {#each shown as clan (clan.id)}
                            <ClanRow
                                {clan}
                                live={live[clan.cocClanTag]}
                                selected={!!clanSidebar?.isOpenFor(String(clan.id))}
                                removing={removing === clan.id}
                                onOpen={() => openClan(clan)}
                                onRemove={() => removeClan(clan)}
                            />
                        {/each}
                    </ul>
                {/if}
            </div>
        {:else if failed}
            <EmptyState role="alert" tone="red" icon={SolarShield} title="Couldn't load the clans">
                <Button onclick={load}><SolarRefresh class="size-4.5" />Try again</Button>
            </EmptyState>
        {:else if clans.length}
            <EmptyState icon={SolarShield} title="No clans match"><Button onclick={() => (searchText = "")}>Clear search</Button></EmptyState>
        {:else}
            <EmptyState icon={SolarShield} title="No clans yet">
                <Button variant="success" onclick={() => openClan(null)}><SolarAdd class="size-5" />Add clan</Button>
            </EmptyState>
        {/if}
    </div>
</div>

<SidePanel
    bind:this={clanSidebar}
    title={editing ? "Edit clan" : "Add clan"}
    description={editing ? (editing.cocClanName ?? editing.cocClanTag) : "Its Discord links and what members have to do."}
>
    <ClanFormSidebar
        onOpen={(check) => (hasEdits = check)}
        clan={editing}
        onSubmit={(payload) => (editing ? updateClan(editing, payload) : createClan(payload))}
        onCancel={() => clanSidebar?.close()}
    />
</SidePanel>

<Dialog
    bind:open={leaveOpen}
    title="Discard changes?"
    description={leaving?.description}
    confirmText="Discard"
    cancelText="Keep editing"
    tone="danger"
    alert
    onConfirm={() => leaving && show(leaving.next)}
/>
