<script lang="ts">
    import ClanBadge from "#lib/components/ClanBadge.svelte";
    import CocAccountPanel from "#lib/components/CocAccountPanel.svelte";
    import FrameBar from "#lib/components/dock/FrameBar.svelte";
    import Field from "#lib/components/form/Field.svelte";
    import FormError from "#lib/components/form/FormError.svelte";
    import { spaForm } from "#lib/components/form/spaForm.js";
    import SubmitButton from "#lib/components/form/SubmitButton.svelte";
    import CocAccountCell from "#lib/components/grid/CocAccountCell.svelte";
    import CwlNicknameCell from "#lib/components/grid/CwlNicknameCell.svelte";
    import UserCell from "#lib/components/grid/UserCell.svelte";
    import SidePanel from "#lib/components/shell/SidePanel.svelte";
    import ActionMenu from "#lib/components/ui/ActionMenu.svelte";
    import Button from "#lib/components/ui/Button.svelte";
    import ConfirmationDialog from "#lib/components/ui/ConfirmationDialog.svelte";
    import Dialog from "#lib/components/ui/Dialog.svelte";
    import Input from "#lib/components/ui/Input.svelte";
    import PageHeader from "#lib/components/ui/PageHeader.svelte";
    import Seo from "#lib/components/ui/Seo.svelte";
    import Spinner from "#lib/components/ui/Spinner.svelte";
    import DataTable from "#lib/components/ui/table/DataTable.svelte";
    import type { TableColumn } from "#lib/components/ui/table/features.js";
    import { InfiniteRows } from "#lib/components/ui/table/infinite.svelte.js";
    import Toggle from "#lib/components/ui/Toggle.svelte";
    import { TONE_TEXT } from "#lib/components/ui/tones.js";
    import UserCombobox, { type ComboboxUser } from "#lib/components/ui/UserCombobox.svelte";
    import { loadGuildNicknames } from "#lib/discordNicknames.js";
    import { jobs } from "#lib/jobs.svelte.js";
    import { toast } from "#lib/toast.js";
    import { cn, errorMessage } from "#lib/utils.js";
    import { formatWeight, TOTALS_NOTE, WEIGHT_NOTE } from "#lib/utils/game.js";
    import { details, listNames, lookupName } from "#lib/utils/names.js";
    import { submitForm } from "#lib/utils/submitForm.js";
    import { Clipboard } from "@ark-ui/svelte/clipboard";
    import {
        createCocAccount,
        deleteCocAccountsBulk,
        getAdminClans,
        getAdminCocAccounts,
        getAdminUsers,
        syncCocAccountWarWeights,
        updateCocAccountExternal,
        type GetAdminClansResponse,
        type GetAdminCocAccountsResponse,
        type SyncCocAccountWarWeightsResponse,
    } from "@repo/clashofclans-client";
    import { renderComponent, renderSnippet, type RowSelectionState, type SortingState } from "@tanstack/svelte-table";
    import { onDestroy, untrack } from "svelte";
    import { z } from "zod";
    import SolarAdd from "~icons/solar/add-linear";
    import SolarCheck from "~icons/solar/check-linear";
    import SolarClose from "~icons/solar/close-linear";
    import SolarCopy from "~icons/solar/copy-linear";
    import SolarDownloadMinimalistic from "~icons/solar/download-minimalistic-bold-duotone";
    import SolarScale from "~icons/solar/scale-bold-duotone";
    import SolarSquareArrowRightUp from "~icons/solar/square-arrow-right-up-linear";
    import SolarTrashBinTrash from "~icons/solar/trash-bin-trash-bold-duotone";
    import SolarWidget4 from "~icons/solar/widget-4-bold-duotone";

    type WarWeightSyncResult = SyncCocAccountWarWeightsResponse["data"];
    type Account = GetAdminCocAccountsResponse["data"]["accounts"][number] & { discordNickname?: string };

    let guildNicknames: Record<string, string> = {};
    let nicknamesLoading = $state(false);
    let searchText = $state("");
    // Kept apart from the field, or typing while more rows load would mix two searches.
    let query = "";
    let searchTimer: ReturnType<typeof setTimeout> | undefined;
    let sorting = $state<SortingState>([{ id: "warWeight", desc: true }]);
    let rowSelection = $state<RowSelectionState>({});
    let selectedIds = $derived(
        Object.keys(rowSelection)
            .filter((id) => rowSelection[id])
            .map(Number),
    );
    let bulkProcessing = $state(false);
    let downloading = $state(false);

    let accountPanel = $state<CocAccountPanel>();

    const WEIGHT_JOB = "coc-accounts:war-weights";
    let weightSyncing = $derived(jobs.running(WEIGHT_JOB));
    let weightPanel: SidePanel | null = $state(null);
    let weightResult = $state.raw<WarWeightSyncResult | null>(null);
    let weightClans = $state.raw<GetAdminClansResponse["data"]["clans"]>([]);
    const unreachable = $derived(new Set(weightResult?.failedClans.map((clan) => clan.tag)));

    let addOpen = $state(false);
    let addMember = $state.raw<ComboboxUser | null>(null);

    const nameOf = (account: Account) => (account.name ? Promise.resolve(account.name) : lookupName(account.cocAccountTag));
    const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

    const addForm = spaForm(
        z.object({
            userId: z.string().min(1, "Pick a member").default(""),
            tag: z
                .string()
                .trim()
                .min(1, "Enter an account tag")
                .transform((tag) => (tag.startsWith("#") ? tag : `#${tag}`))
                .pipe(z.string().max(20, "That's too long for a tag"))
                .default(""),
            isExternal: z.boolean().default(false),
        }),
        {
            onSubmit: async (body) => {
                try {
                    const resp = await createCocAccount({ body });
                    if (!resp.data) return errorMessage(resp.error) ?? "Failed to add account";
                    addOpen = false;
                    const { cocAccountTag: tag, isExternal } = resp.data.data.account;
                    const owner = addMember?.name;
                    void lookupName(tag).then((name) =>
                        toast.success(`${name} linked to ${owner}`, {
                            description: details(name !== tag && tag, isExternal && "External, only for CWL"),
                        }),
                    );
                    list.refresh();
                } catch (error) {
                    return errorMessage(error) ?? "Failed to add account";
                }
            },
        },
    );
    const { form: addValues, attach: addAttach, submitting: adding } = addForm;

    function setAddMember(member: ComboboxUser | null) {
        addMember = member;
        $addValues.userId = member?.id ?? "";
    }

    function openAdd() {
        addForm.reset();
        addMember = null;
        addOpen = true;
    }

    async function searchUsers(query: string): Promise<ComboboxUser[]> {
        try {
            const resp = await getAdminUsers({ query: { search: query, limit: 8 } });
            if (resp.data) return resp.data.data.users as ComboboxUser[];
        } catch {}
        return [];
    }

    const list = new InfiniteRows<Account>(async (offset, limit) => {
        const sort = sorting[0];
        try {
            const resp = await getAdminCocAccounts({
                query: { limit, offset, search: query || undefined, sortBy: sort?.id, sortDir: sort ? (sort.desc ? "desc" : "asc") : undefined },
            });
            if (!resp.data) throw new Error(errorMessage(resp.error));
            return {
                rows: resp.data.data.accounts.map((a) => ({ ...a, discordNickname: a.discordUserId ? guildNicknames[a.discordUserId] : undefined })),
                total: resp.data.data.total,
            };
        } catch (error) {
            toast.error("Failed to load COC accounts", { description: error instanceof Error ? error.message : "An unknown error occurred" });
            return null;
        }
    });

    function search(delay: number) {
        clearTimeout(searchTimer);
        searchTimer = setTimeout(() => {
            if (query === searchText.trim()) return;
            query = searchText.trim();
            list.reset();
        }, delay);
    }
    onDestroy(() => clearTimeout(searchTimer));

    async function loadNicknames() {
        nicknamesLoading = true;
        try {
            guildNicknames = await loadGuildNicknames();
            list.update(
                (a) => !!a.discordUserId,
                (a) => ({ discordNickname: guildNicknames[a.discordUserId] }),
            );
        } finally {
            nicknamesLoading = false;
        }
    }

    const fwaMembersUrl = (clanTag: string) => `https://fwastats.com/Clan/${encodeURIComponent(clanTag.replace(/^#/, ""))}/Members.json`;

    async function openWeights() {
        weightResult = null;
        weightPanel?.open("war-weights");
        const resp = await getAdminClans({}).catch(() => null);
        if (resp?.data) weightClans = resp.data.data.clans;
    }

    function syncWarWeights() {
        jobs.start(WEIGHT_JOB, "Syncing war weights from FWA", async () => {
            try {
                const resp = await syncCocAccountWarWeights({ body: {} });
                if (!resp.data) throw new Error(errorMessage(resp.error) ?? "Failed to sync war weights");
                const { updated, failedClans } = resp.data.data;
                const message = `Updated ${plural(updated, "war weight")}`;
                if (failedClans.length)
                    toast.warning(message, { description: `${plural(failedClans.length, "clan")} couldn't be reached, so paste those in` });
                else toast.success(message);
                return resp.data.data;
            } catch (error) {
                toast.error("War weight sync failed", { description: errorMessage(error), action: { label: "Try again", onClick: syncWarWeights } });
            }
        });
    }
    jobs.onResult<WarWeightSyncResult | undefined>(WEIGHT_JOB, (result) => {
        if (!result) return;
        weightResult = result;
        list.reset();
    });

    type FwaMember = { tag: string; weight: number };

    function parseFwaMembers(text: string): FwaMember[] | null {
        try {
            const parsed: unknown = JSON.parse(text);
            if (!Array.isArray(parsed)) return null;
            return (parsed as Partial<FwaMember>[])
                .filter((m): m is FwaMember => !!m && typeof m.tag === "string" && typeof m.weight === "number" && m.weight > 0)
                .map(({ tag, weight }) => ({ tag, weight }));
        } catch {
            return null;
        }
    }

    const pasteForm = spaForm(
        z.object({
            json: z
                .string()
                .trim()
                .min(1, "Paste a clan's Members.json")
                .superRefine((text, context) => {
                    const members = text ? parseFwaMembers(text) : [];
                    if (!members) context.addIssue({ code: "custom", message: "That doesn't look like FWA JSON" });
                    else if (text && members.length === 0) context.addIssue({ code: "custom", message: "There are no usable weights in it" });
                })
                .default(""),
        }),
        {
            resetForm: true,
            onSubmit: async ({ json }) => {
                try {
                    const resp = await syncCocAccountWarWeights({ body: { members: parseFwaMembers(json) ?? [] } });
                    if (!resp.data) return errorMessage(resp.error) ?? "Failed to apply weights";
                    const { updated } = resp.data.data;
                    if (!updated) return "None of these belong to a linked account, or the weights can't be right";
                    toast.success(`Updated ${plural(updated, "war weight")} from the pasted roster`);
                    list.reset();
                } catch (error) {
                    return errorMessage(error) ?? "Failed to apply weights";
                }
            },
        },
    );
    const { form: pasteValues, attach: pasteAttach, submitting: pasting } = pasteForm;
    const pasted = $derived(parseFwaMembers($pasteValues.json ?? ""));

    function clearSelection() {
        rowSelection = {};
    }

    // The bulk delete endpoint caps each request at 200 ids, so split larger selections into sequential batches.
    const BULK_BATCH_SIZE = 200;
    function chunk<T>(items: T[], size: number): T[][] {
        const batches: T[][] = [];
        for (let i = 0; i < items.length; i += size) batches.push(items.slice(i, i + size));
        return batches;
    }

    async function bulkDelete() {
        if (selectedIds.length === 0) return;
        bulkProcessing = true;
        const ids = selectedIds;
        const wanted = new Set(ids);
        const picked = list.rows.filter((a) => wanted.has(a.id));
        const naming = Promise.all(picked.slice(0, 3).map(nameOf));
        try {
            let count = 0;
            for (const batch of chunk(ids, BULK_BATCH_SIZE)) {
                const resp = await deleteCocAccountsBulk({ body: { ids: batch } });
                if (!resp.data) throw new Error(errorMessage(resp.error));
                count += resp.data.data.count;
            }
            toast.success(`${count} account${count === 1 ? "" : "s"} deleted`, { description: listNames(await naming, count) });
            clearSelection();
            list.refresh();
        } catch (error) {
            toast.error(`Couldn't delete ${ids.length} account${ids.length === 1 ? "" : "s"}`, { description: errorMessage(error) });
            list.refresh();
        } finally {
            bulkProcessing = false;
        }
    }

    function csvCell(value: unknown): string {
        const s = value == null ? "" : String(value);
        return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    }

    const CSV_COLUMNS: { header: string; field: string }[] = [
        { header: "Tag", field: "cocAccountTag" },
        { header: "Discord ID", field: "discordUserId" },
        { header: "Clan", field: "clanName" },
        { header: "Town Hall", field: "townHall" },
        { header: "Total Donated", field: "totalDonated" },
        { header: "Total Received", field: "totalReceived" },
        { header: "Clan Games", field: "clanGames" },
        { header: "Capital Gold Looted", field: "capitalGoldLooted" },
        { header: "Capital Gold Contributed", field: "capitalGoldContributed" },
        { header: "Nickname", field: "discordNickname" },
    ];

    async function downloadCsv() {
        downloading = true;
        const toastId = toast.loading("Preparing CSV…");
        try {
            const PAGE = 200;
            const rows: Record<string, unknown>[] = [];
            for (let offset = 0; ; offset += PAGE) {
                const resp = await getAdminCocAccounts({ query: { limit: PAGE, offset, search: query || undefined } });
                if (!resp.data) throw new Error("Failed to load accounts");
                rows.push(
                    ...resp.data.data.accounts.map((a) => ({ ...a, discordNickname: a.discordUserId ? guildNicknames[a.discordUserId] : undefined })),
                );
                if (rows.length >= resp.data.data.total || resp.data.data.accounts.length === 0) break;
            }

            const lines = [
                CSV_COLUMNS.map((c) => csvCell(c.header)).join(","),
                ...rows.map((r) => CSV_COLUMNS.map((c) => csvCell(r[c.field])).join(",")),
            ];
            const blob = new Blob([lines.join("\n")], { type: "text/csv;charset=utf-8;" });
            const url = URL.createObjectURL(blob);
            const a = document.createElement("a");
            a.href = url;
            a.download = `coc-accounts-${new Date().toISOString().slice(0, 10)}.csv`;
            a.click();
            URL.revokeObjectURL(url);
            toast.success(`Exported ${rows.length} account${rows.length === 1 ? "" : "s"}`, { id: toastId });
        } catch (error) {
            toast.error("Failed to export CSV", { id: toastId, description: error instanceof Error ? error.message : undefined });
        } finally {
            downloading = false;
        }
    }

    const formatNumber = (value: unknown) => (value != null ? Number(value).toLocaleString() : "");

    type StatField = "totalDonated" | "totalReceived" | "clanGames" | "capitalGoldLooted" | "capitalGoldContributed";

    async function saveExternal(account: Account, isExternal: boolean) {
        const previous = account.isExternal;
        const naming = nameOf(account);
        const same = (a: Account) => a.id === account.id;
        list.update(same, () => ({ isExternal }));
        try {
            const resp = await updateCocAccountExternal({ path: { id: account.id }, body: { isExternal } });
            if (!resp.data) throw new Error(errorMessage(resp.error));
            list.update(same, () => ({ isExternal: resp.data.data.account.isExternal }));
            toast.success(`${await naming} is now ${resp.data.data.account.isExternal ? "an external" : "a main"} account`, {
                description: details(account.cocAccountTag, `Owned by ${account.ownerName}`),
            });
        } catch (error) {
            list.update(same, () => ({ isExternal: previous }));
            toast.error(`Couldn't make ${await naming} ${isExternal ? "an external" : "a main"} account`, { description: errorMessage(error) });
        }
    }

    const CAPITAL_NOTE = "All time, straight from the game. It updates about once a day.";

    function statColumn(field: StatField, header: string, size: number, note: string): TableColumn<Account> {
        return { accessorKey: field, header, size, cell: ({ getValue }) => formatNumber(getValue()), meta: { note } };
    }

    const columns: TableColumn<Account>[] = [
        {
            accessorKey: "ownerName",
            header: "User",
            size: 220,
            cell: ({ row: { original: a } }) =>
                renderComponent(UserCell, { name: a.ownerName, image: a.ownerImage, discordId: a.discordUserId, role: a.ownerRole }),
        },
        {
            accessorKey: "discordNickname",
            header: "Nickname",
            size: 150,
            enableSorting: false,
            cell: ({ getValue }) => renderComponent(CwlNicknameCell, { value: getValue(), loading: nicknamesLoading }),
        },
        {
            accessorKey: "cocAccountTag",
            header: "Account",
            size: 312,
            cell: ({ row }) =>
                renderComponent(CocAccountCell, {
                    account: { ...row.original, cocAccountName: row.original.name ?? undefined },
                    onOpen: () => accountPanel?.open(row.original),
                }),
        },
        {
            accessorKey: "clanName",
            header: "Clan",
            size: 180,
            cell: ({ row }) => renderSnippet(clanCell, row.original),
        },
        {
            accessorKey: "warWeight",
            header: "War weight",
            size: 130,
            cell: ({ row }) => formatWeight(row.original.warWeight, row.original.weightEstimated),
            meta: { note: WEIGHT_NOTE },
        },
        {
            accessorKey: "isExternal",
            header: "External",
            size: 110,
            cell: ({ row }) => renderSnippet(externalCell, row.original),
        },
        {
            accessorKey: "warPreference",
            header: "War",
            size: 100,
            cell: ({ row }) => renderSnippet(warCell, row.original),
            meta: { note: "The in or out for war setting they chose in the game. It can be up to a day old. Open the account to check it again." },
        },
        statColumn("totalDonated", "Donated", 140, TOTALS_NOTE),
        statColumn("totalReceived", "Received", 140, TOTALS_NOTE),
        statColumn("clanGames", "Clan games", 130, TOTALS_NOTE),
        statColumn("capitalGoldLooted", "Capital looted", 160, CAPITAL_NOTE),
        statColumn("capitalGoldContributed", "Capital contributed", 190, CAPITAL_NOTE),
    ];

    $effect(() => {
        sorting; // track
        untrack(() => list.reset());
    });
    loadNicknames();
</script>

{#snippet clanCell(account: Account)}
    {#if account.clanName}
        <span class="flex min-w-0 items-center gap-2.5">
            <ClanBadge src={account.clanBadge} /><span class="truncate">{account.clanName}</span>
        </span>
    {/if}
{/snippet}

{#snippet warCell({ warPreference }: Account)}
    {#if warPreference}
        <span class={warPreference === "out" ? "font-medium text-taupe-100" : "text-taupe-500"}>{warPreference === "out" ? "Out" : "In"}</span>
    {/if}
{/snippet}

{#snippet externalCell(account: Account)}
    <Input
        type="checkbox"
        class="mx-auto"
        checked={account.isExternal}
        onchange={(e) => saveExternal(account, e.currentTarget.checked)}
        aria-label="External account"
    />
{/snippet}

<Seo title="COC Accounts" description="View linked Clash of Clans accounts and manage their war weights." />

<div class="flex size-full flex-col">
    <PageHeader
        title="COC Accounts"
        subtitleLoading={list.loading && list.rows.length === 0}
        subtitle={plural(list.total, "account")}
        class="p-4 pb-3 lg:p-6 lg:pb-4"
    >
        {#snippet actions()}
            <Input
                type="search"
                placeholder="Search accounts"
                aria-label="Search accounts"
                bind:value={searchText}
                oninput={() => search(300)}
                onchange={() => search(0)}
                class="min-w-28 flex-1 @4xl:max-w-80"
            />
            <Button variant="success" onclick={openAdd}><SolarAdd class="size-5" />Add account</Button>
            <ActionMenu
                label="More actions"
                class="size-10 rounded-2xl bg-taupe-800 hover:bg-taupe-700 data-[state=open]:bg-taupe-700"
                items={[
                    {
                        value: "weights",
                        label: "Get war weights from FWA",
                        icon: SolarScale,
                    },
                    { value: "csv", label: downloading ? "Exporting CSV…" : "Export as CSV", icon: SolarDownloadMinimalistic, disabled: downloading },
                ]}
                onSelect={(action) => {
                    if (action === "weights") void openWeights();
                    else downloadCsv();
                }}
            />
        {/snippet}
    </PageHeader>

    <div class="min-h-0 flex-1">
        <DataTable
            data={list.rows}
            {columns}
            getRowId={(a) => String(a.id)}
            loading={list.loading}
            manualSorting
            bind:sorting
            selectable
            bind:rowSelection
            emptyText="No accounts match"
            onEndReached={() => list.loadMore()}
            rowClass={(a) => accountPanel?.isOpenFor(a.id) && "bg-taupe-900"}
        />
    </div>

    {#if selectedIds.length > 0}
        <FrameBar label="Selected accounts">
            <span class="mr-auto text-sm font-medium text-taupe-100 tabular-nums">{selectedIds.length} selected</span>
            <ConfirmationDialog
                title="Delete {plural(selectedIds.length, 'account')}?"
                description="This also deletes their CWL applications and cannot be undone."
                confirmText="Delete"
                tone="danger"
                onConfirm={bulkDelete}
            >
                <Button variant="danger" disabled={bulkProcessing}>
                    {#if bulkProcessing}<Spinner class="size-5" />{:else}<SolarTrashBinTrash class="size-5" />{/if}
                    Delete
                </Button>
            </ConfirmationDialog>
            <Button
                variant="ghost"
                size="icon"
                class="size-10 rounded-2xl"
                disabled={bulkProcessing}
                onclick={clearSelection}
                tooltip="Clear selection"
            >
                <SolarClose />
            </Button>
        </FrameBar>
    {/if}
</div>

<CocAccountPanel
    bind:this={accountPanel}
    onChanged={() => list.refresh()}
    onPlayer={(id, { townHallLevel: townHall, name, clan, warPreference = null }) =>
        list.update(
            (a) => a.id === id,
            () => ({ townHall, name, warPreference, clanName: clan?.name ?? null, clanBadge: clan?.badgeUrls.small ?? null }),
        )}
/>

<SidePanel
    bind:this={weightPanel}
    title="War weights"
    description="Most are worked out from each account's levels. FWA's real numbers keep them accurate, so bring those in about once a month."
>
    <div class="flex flex-col gap-6">
        <Button variant="success" disabled={weightSyncing} onclick={syncWarWeights}>
            {#if weightSyncing}<Spinner class="size-4.5" />Getting them{:else}<SolarScale class="size-4.5" />Get them from FWA{/if}
        </Button>
        <section class="flex flex-col gap-3">
            <div class="flex flex-col">
                <h3 class="text-sm font-semibold text-taupe-50">Or paste them in</h3>
                <p class="text-xs text-taupe-400">
                    {unreachable.size
                        ? "FWA couldn't be reached for the clans in yellow. Open each one, copy the whole page and paste it below."
                        : "Only needed when FWA can't be reached. Open a clan, copy the whole page and paste it below."}
                </p>
            </div>
            <ul class="flex flex-wrap gap-1.5">
                {#each weightClans as clan (clan.cocClanTag)}
                    <li class="min-w-0">
                        <a
                            href={fwaMembersUrl(clan.cocClanTag)}
                            target="_blank"
                            rel="noopener noreferrer"
                            class={cn(
                                "tap flex h-8 items-center gap-1.5 rounded-xl bg-taupe-800 px-3 text-xs font-medium text-taupe-200 outline-none hover:bg-taupe-700 focus-visible:ring-2 focus-visible:ring-taupe-400/70",
                                unreachable.has(clan.cocClanTag) && TONE_TEXT.amber,
                            )}
                        >
                            <span class="truncate">{clan.cocClanName ?? clan.cocClanTag}</span>
                            <SolarSquareArrowRightUp class="size-3.5 shrink-0 opacity-60" />
                        </a>
                    </li>
                {/each}
            </ul>
            <form {@attach pasteAttach} method="POST" class="flex flex-col gap-3">
                <Field form={pasteForm} name="json" label="What you copied">
                    {#snippet children(props)}
                        {#await import("#lib/components/ui/JsonEditor.svelte")}
                            <div class="h-36 skeleton rounded-2xl"></div>
                        {:then { default: JsonEditor }}
                            <JsonEditor
                                {...props}
                                bind:value={$pasteValues.json}
                                label="What you copied"
                                placeholder={'[{ "tag": "#2PP0JCCL", "weight": 145000 }]'}
                                disabled={$pasting}
                            />
                        {/await}
                    {/snippet}
                </Field>
                <FormError form={pasteForm} />
                <div class="flex items-center justify-between gap-3">
                    <p class="text-xs text-taupe-400" aria-live="polite">
                        {pasted?.length ? `${plural(pasted.length, "weight")} ready to save` : ""}
                    </p>
                    <SubmitButton form={pasteForm} disabled={!$pasteValues.json?.trim()}>Save weights</SubmitButton>
                </div>
            </form>
        </section>
    </div>
</SidePanel>

<Dialog
    bind:open={addOpen}
    title="Add account"
    description="Links a Clash of Clans account to a member without asking for their API token."
    confirmText="Add account"
    confirmDisabled={$adding}
    onConfirm={() => submitForm(addForm)}
>
    <form {@attach addAttach} method="POST" class="flex flex-col gap-4">
        <Field form={addForm} name="userId" label="Member">
            {#snippet children(props)}
                <UserCombobox
                    {...props}
                    bind:value={() => addMember, setAddMember}
                    search={searchUsers}
                    placeholder="Name or Discord ID"
                    disabled={$adding}
                />
            {/snippet}
        </Field>
        <Field form={addForm} name="tag" label="Account tag">
            {#snippet children(props)}
                <Input {...props} placeholder="#2PP0JCCL" autocomplete="off" bind:value={$addValues.tag} disabled={$adding} />
            {/snippet}
        </Field>
        <Field form={addForm} name="isExternal" label="External" help="Only brought in for CWL." inline>
            {#snippet children(props)}
                <Toggle {...props} bind:checked={$addValues.isExternal} disabled={$adding} />
            {/snippet}
        </Field>
        <FormError form={addForm} />
        <input type="submit" hidden />
    </form>
</Dialog>
