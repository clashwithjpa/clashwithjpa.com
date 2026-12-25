<script lang="ts">
    import ClanBadge from "#lib/components/ClanBadge.svelte";
    import CocAccountPanel from "#lib/components/CocAccountPanel.svelte";
    import FrameBar from "#lib/components/dock/FrameBar.svelte";
    import Field from "#lib/components/form/Field.svelte";
    import FormError from "#lib/components/form/FormError.svelte";
    import { spaForm } from "#lib/components/form/spaForm.js";
    import ClanCell from "#lib/components/grid/ClanCell.svelte";
    import CocAccountCell from "#lib/components/grid/CocAccountCell.svelte";
    import CwlNicknameCell from "#lib/components/grid/CwlNicknameCell.svelte";
    import CwlStatusCell from "#lib/components/grid/CwlStatusCell.svelte";
    import FilterChip from "#lib/components/grid/FilterChip.svelte";
    import FilterChips from "#lib/components/grid/FilterChips.svelte";
    import UserCell from "#lib/components/grid/UserCell.svelte";
    import ActionMenu from "#lib/components/ui/ActionMenu.svelte";
    import Badge from "#lib/components/ui/Badge.svelte";
    import Button from "#lib/components/ui/Button.svelte";
    import ConfirmationDialog from "#lib/components/ui/ConfirmationDialog.svelte";
    import Dialog from "#lib/components/ui/Dialog.svelte";
    import Input from "#lib/components/ui/Input.svelte";
    import PageHeader from "#lib/components/ui/PageHeader.svelte";
    import type { Option } from "#lib/components/ui/Select.svelte";
    import Select from "#lib/components/ui/Select.svelte";
    import Seo from "#lib/components/ui/Seo.svelte";
    import Spinner from "#lib/components/ui/Spinner.svelte";
    import DataTable from "#lib/components/ui/table/DataTable.svelte";
    import type { TableColumn } from "#lib/components/ui/table/features.js";
    import { TONE_TEXT } from "#lib/components/ui/tones.js";
    import { townHallUrl } from "#lib/components/ui/TownHall.svelte";
    import UserCombobox, { type ComboboxUser } from "#lib/components/ui/UserCombobox.svelte";
    import { loadGuildNicknames } from "#lib/discordNicknames.js";
    import { toast } from "#lib/toast.js";
    import { errorMessage, formatDate, formatDateTime } from "#lib/utils.js";
    import { normalizeTag } from "#lib/utils/game.js";
    import { details, listNames } from "#lib/utils/names.js";
    import { submitForm } from "#lib/utils/submitForm.js";
    import {
        assignCwlApplication,
        assignCwlApplicationsBulk,
        createCwlApplication,
        deleteCwlApplicationsBulk,
        getAdminUsers,
        getCocClanMembers,
        getCwlApplications,
        getCwlSeasons,
        getJpaCwlClans,
        getUserCocAccountsByUserId,
        updateCocAccountWarWeight,
    } from "@repo/clashofclans-client";
    import { renderComponent, renderSnippet, type RowSelectionState } from "@tanstack/svelte-table";
    import { untrack } from "svelte";
    import { z } from "zod";
    import SolarCheck from "~icons/solar/check-linear";
    import SolarChecklistMinimalistic from "~icons/solar/checklist-minimalistic-bold-duotone";
    import SolarClose from "~icons/solar/close-linear";
    import SolarCupStar from "~icons/solar/cup-star-bold-duotone";
    import SolarDangerTriangle from "~icons/solar/danger-triangle-bold-duotone";
    import SolarDownloadMinimalistic from "~icons/solar/download-minimalistic-bold-duotone";
    import SolarRefresh from "~icons/solar/refresh-linear";
    import SolarShield from "~icons/solar/shield-bold-duotone";
    import SolarTransferHorizontal from "~icons/solar/transfer-horizontal-bold-duotone";
    import SolarTrashBinTrash from "~icons/solar/trash-bin-trash-bold-duotone";
    import SolarUserPlusRounded from "~icons/solar/user-plus-rounded-bold-duotone";
    import { accountOf, type Application } from "./applications";
    import ExtraMembers, { type ExtraMember, type LinkedAccount } from "./ExtraMembers.svelte";

    type TableRow = Application & { joinedStatus: JoinStatus; wrongClan: string };

    let { data }: { data: { canDelete: boolean } } = $props();

    let applications = $state<Application[]>([]);
    let loading = $state(true);
    let clanOptions = $state<Option[]>([{ label: "Unassigned", value: "", tone: "amber" }]);
    let clanNameByTag = $state<Record<string, string>>({});
    let clanBadgeByTag = $state<Record<string, string | null>>({});
    let homeClans = $derived(new Map(applications.filter((a) => a.clanName).map((a) => [normalizeTag(a.cocAccountClan), a])));
    let total = $state(0);
    let nicknamesLoading = $state(false);
    let nicknameLoadId = 0;
    let filterMode = $state<string>("all");
    let clanFilter = $state<string>("all");
    let seasons = $state<{ id: number; name: string }[]>([]);
    let selectedSeasonValue = $state<string>("");
    let currentSeasonId = $state<number | null>(null);
    let loadedSeasonId = $state<number | null>(null);
    let seasonOptions = $derived<Option[]>(seasons.map((s) => ({ label: s.name, value: String(s.id) })));

    // Missing key = not yet fetched; `{ ok: false }` = fetch failed.
    type RosterEntry = { ok: true; members: Map<string, Pick<ExtraMember, "name" | "townHall">> } | { ok: false };
    let clanRosters = $state<Record<string, RosterEntry>>({});
    let rostersLoading = $state(false);

    let dataTable = $state<ReturnType<typeof DataTable<TableRow>> | null>(null);
    let rowSelection = $state<RowSelectionState>({});
    let bulkClan = $state<string>("");
    let bulkProcessing = $state(false);
    let searchText = $state("");

    let accountPanel = $state<CocAccountPanel>();

    // Exclude the "Unassigned" entry so bulk assign can't accidentally mass-unassign.
    let bulkClanOptions = $derived(clanOptions.filter((o) => o.value !== ""));
    let displayedApplications = $derived(
        clanFilter === "all"
            ? applications
            : clanFilter === "wrong-clan"
              ? applications.filter((a) => joinedInfo(a).status === "wrong-clan")
              : applications.filter((a) => a.assignedTo === clanFilter),
    );
    let displayedRows = $derived(dataTable?.getDisplayedRows() ?? displayedApplications);
    let unassignedCount = $derived(displayedRows.filter((a) => !a.assignedTo).length);
    let displayedCount = $derived(displayedRows.length);
    let activeFilters = $derived(dataTable?.getActiveFilterCount() ?? 0);
    // Rows hidden by search or a filter drop out of the selection, so bulk actions only ever touch what's listed.
    let selectedIds = $derived.by(() => {
        const visible = new Set(displayedRows.map((a) => a.id));
        return Object.keys(rowSelection)
            .filter((id) => rowSelection[id])
            .map(Number)
            .filter((id) => visible.has(id));
    });

    async function loadClans() {
        try {
            const resp = await getJpaCwlClans({});
            if (resp.data) {
                const clans = Object.values(resp.data.data.clans);
                clanOptions = [
                    { label: "Unassigned", value: "", tone: "amber" },
                    ...clans.map((c) => ({
                        label: `${c.clanName} - ${c.clanLeague} (${c.clanTag})`,
                        value: c.clanTag,
                        icon: c.clanBadge ?? SolarShield,
                    })),
                ];
                clanNameByTag = Object.fromEntries(clans.map((c) => [normalizeTag(c.clanTag), c.clanName]));
                clanBadgeByTag = Object.fromEntries(clans.map((c) => [normalizeTag(c.clanTag), c.clanBadge]));
            }
        } catch {}
    }

    async function loadSeasons() {
        try {
            const resp = await getCwlSeasons({});
            if (resp.data) seasons = resp.data.data.seasons;
        } catch {}
    }

    type LinkedCocAccount = { cocAccountTag: string; isExternal: boolean; name?: string; icon?: string };

    let registerOpen = $state(false);
    let registerMember = $state.raw<ComboboxUser | null>(null);
    let linkedAccounts = $state<LinkedCocAccount[]>([]);
    let accountsStatus = $state<"idle" | "loading" | "failed">("idle");
    let accountsRequest = 0;

    let registerAccountOptions = $derived<Option[]>(
        linkedAccounts.map((a) => ({
            label: a.name ?? a.cocAccountTag,
            hint: [a.name && a.cocAccountTag, a.isExternal && "External"].filter(Boolean).join(" · ") || undefined,
            value: a.cocAccountTag,
            icon: a.icon,
        })),
    );

    const registerForm = spaForm(
        z.object({
            userId: z.string().min(1, "Pick a member").default(""),
            tag: z.string().min(1, "Pick an account").default(""),
            preferenceNum: z
                .number()
                .int("Use a whole number")
                .min(1, "Use 1 to 99")
                .max(99, "Use 1 to 99")
                .nullable()
                .transform((preference) => preference ?? 1)
                .default(1),
            seasonId: z.string().default(""),
            clanTag: z.string().default(""),
        }),
        {
            onSubmit: async ({ seasonId: season, clanTag, ...body }) => {
                const seasonId = season ? Number(season) : undefined;
                try {
                    const resp = await createCwlApplication({ body: { ...body, seasonId } });
                    if (!resp.data) return errorMessage(resp.error) ?? "Failed to register application";
                    const { application } = resp.data.data;
                    const assigned = clanTag !== "" && (await assignRegistered(application.id, clanTag));
                    registerOpen = false;
                    const seasonName = seasons.find((s) => s.id === seasonId)?.name;
                    toast.success(`${application.cocAccountName} is registered for CWL`, {
                        description: details(assigned && `Assigned to ${clanName(clanTag)}`, seasonName, application.cocAccountTag),
                    });
                    if (clanTag && !assigned) {
                        toast.error(`Couldn't assign ${application.cocAccountName} to ${clanName(clanTag)}`, {
                            description: "The registration is saved. Pick the clan again from the list.",
                        });
                    }
                    if (seasonId != null && String(seasonId) !== selectedSeasonValue) selectedSeasonValue = String(seasonId);
                    else load();
                } catch (e) {
                    return errorMessage(e) ?? "Failed to register application";
                }
            },
        },
    );
    const { form: registerValues, attach: registerAttach, submitting: registering } = registerForm;

    function openRegister() {
        registerForm.reset({ data: { seasonId: selectedSeasonValue || (seasons[0] ? String(seasons[0].id) : "") } });
        setRegisterMember(null);
        registerOpen = true;
    }

    async function assignRegistered(id: number, clanTag: string) {
        try {
            return !!(await assignCwlApplication({ path: { id }, body: { clanTag } })).data;
        } catch {
            return false;
        }
    }

    function registerExtra(account: LinkedAccount) {
        if (!account.ownerUserId) return;
        const used = new Set(applications.filter((a) => a.discordUserId === account.discordUserId).map((a) => a.preferenceNum));
        let preferenceNum = 1;
        while (used.has(preferenceNum)) preferenceNum++;
        const clanTag = clanOptions.find((o) => normalizeTag(o.value) === normalizeTag(clanFilter))?.value ?? "";
        registerForm.reset({ data: { seasonId: selectedSeasonValue, preferenceNum: Math.min(preferenceNum, 99), clanTag } });
        setRegisterMember(
            {
                id: account.ownerUserId,
                name: account.ownerName ?? "Unknown",
                discordId: account.discordUserId,
                image: account.ownerImage,
                role: account.ownerRole as ComboboxUser["role"],
            },
            {
                cocAccountTag: account.cocAccountTag,
                isExternal: account.isExternal ?? false,
                name: account.name,
                icon: account.townHall ? townHallUrl(account.townHall) : undefined,
            },
        );
        registerOpen = true;
    }

    function setRegisterMember(member: ComboboxUser | null, account?: LinkedCocAccount) {
        registerMember = member;
        $registerValues.userId = member?.id ?? "";
        $registerValues.tag = account?.cocAccountTag ?? "";
        linkedAccounts = account ? [account] : [];
        void loadLinkedAccounts(member);
    }

    async function loadLinkedAccounts(member: ComboboxUser | null) {
        const id = ++accountsRequest;
        accountsStatus = member ? "loading" : "idle";
        if (!member) return;
        try {
            const resp = await getUserCocAccountsByUserId({ path: { userid: member.id } });
            if (!resp.data) throw new Error();
            const accounts = resp.data.data.accounts.map(({ cocAccountTag, isExternal, playerName, townHall }) => ({
                cocAccountTag,
                isExternal,
                name: playerName ?? undefined,
                icon: townHall ? townHallUrl(townHall) : undefined,
            }));
            if (id !== accountsRequest) return;
            linkedAccounts = accounts;
            accountsStatus = "idle";
            if (accounts.length === 1) $registerValues.tag = accounts[0]!.cocAccountTag;
        } catch {
            if (id === accountsRequest) accountsStatus = "failed";
        }
    }

    async function searchUsers(query: string): Promise<ComboboxUser[]> {
        try {
            const resp = await getAdminUsers({ query: { search: query, limit: 8 } });
            if (resp.data) return resp.data.data.users as ComboboxUser[];
        } catch {}
        return [];
    }

    let downloading = $state(false);

    function csvCell(value: unknown): string {
        const s = value == null ? "" : String(value);
        return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    }

    const CSV_COLUMNS: { header: string; value: (a: Application) => unknown }[] = [
        { header: "Discord", value: (a) => a.discordUsername },
        { header: "Nickname", value: (a) => a.discordNickname ?? "" },
        { header: "Discord ID", value: (a) => a.discordUserId },
        { header: "Account", value: (a) => a.cocAccountName },
        { header: "Tag", value: (a) => a.cocAccountTag },
        { header: "Clan", value: (a) => a.cocAccountClan ?? "" },
        { header: "Preference", value: (a) => a.preferenceNum },
        { header: "Weight", value: (a) => a.cocAccountWeight },
        { header: "Applied", value: (a) => (a.appliedAt ? formatDateTime(a.appliedAt) : "") },
        { header: "Assigned Clan", value: (a) => (a.assignedTo ? (clanNameByTag[normalizeTag(a.assignedTo)] ?? a.assignedTo) : "") },
        {
            header: "Status",
            value: (a) => {
                const info = joinedInfo(a);
                return info.status === "wrong-clan" ? `wrong-clan: ${info.wrongClan}` : info.status;
            },
        },
    ];

    function downloadCsv() {
        downloading = true;
        try {
            const list = displayedRows;
            const lines = [
                CSV_COLUMNS.map((c) => csvCell(c.header)).join(","),
                ...list.map((a) => CSV_COLUMNS.map((c) => csvCell(c.value(a))).join(",")),
            ];
            const blob = new Blob([lines.join("\n")], { type: "text/csv;charset=utf-8;" });
            const url = URL.createObjectURL(blob);
            const link = document.createElement("a");
            link.href = url;
            const seasonName = seasons.find((s) => String(s.id) === selectedSeasonValue)?.name;
            link.download = `cwl-applications${seasonName ? `-${seasonName.replace(/\s+/g, "-")}` : ""}-${new Date().toISOString().slice(0, 10)}.csv`;
            link.click();
            URL.revokeObjectURL(url);
            toast.success(`Exported ${list.length} application${list.length === 1 ? "" : "s"}`);
        } catch (error) {
            toast.error("Failed to export CSV", { description: error instanceof Error ? error.message : undefined });
        } finally {
            downloading = false;
        }
    }

    async function load() {
        loading = true;
        try {
            const resp = await getCwlApplications({
                query: {
                    seasonId: selectedSeasonValue ? Number(selectedSeasonValue) : undefined,
                    unassigned: filterMode === "unassigned" ? "true" : undefined,
                },
            });
            if (resp.data) {
                let list = resp.data.data.applications;
                if (filterMode === "assigned") list = list.filter((a) => a.assignedTo);
                applications = list.map((a) => ({ ...a }));
                total = resp.data.data.total;
                loadedSeasonId = resp.data.data.seasonId;
                if (!selectedSeasonValue && loadedSeasonId != null) {
                    currentSeasonId = loadedSeasonId;
                    selectedSeasonValue = String(loadedSeasonId);
                }
            } else {
                toast.error("Failed to load CWL applications", { description: errorMessage(resp.error) });
            }
        } catch (e) {
            toast.error("Failed to load CWL applications", { description: errorMessage(e) });
        } finally {
            loading = false;
        }
        void loadNicknames();
    }

    async function loadNicknames() {
        const id = ++nicknameLoadId;
        nicknamesLoading = true;
        try {
            const nicknames = await loadGuildNicknames();
            if (id !== nicknameLoadId) return;
            applications = applications.map((a) => ({ ...a, discordNickname: nicknames[a.discordUserId] }));
        } finally {
            if (id === nicknameLoadId) nicknamesLoading = false;
        }
    }

    async function assign({ id, cocAccountName, assignedTo }: Application, clanTag: string) {
        try {
            const resp = await assignCwlApplication({ path: { id }, body: { clanTag: clanTag || null } });
            if (resp.data) {
                const before = assignedTo ? `Was in ${clanName(assignedTo)}` : undefined;
                toast.success(clanTag ? `${cocAccountName} assigned to ${clanName(clanTag)}` : `${cocAccountName} is unassigned`, {
                    description: before,
                });
                return resp.data.data.application.assignedTo ?? "";
            }
            toast.error(`Couldn't move ${cocAccountName}`, { description: errorMessage(resp.error) });
        } catch (e) {
            toast.error(`Couldn't move ${cocAccountName}`, { description: errorMessage(e) });
        }
        return null;
    }

    async function bulkAssign() {
        if (selectedIds.length === 0 || !bulkClan) return;
        bulkProcessing = true;
        const ids = selectedIds;
        try {
            const resp = await assignCwlApplicationsBulk({ body: { ids, clanTag: bulkClan } });
            if (!resp.data) throw new Error(errorMessage(resp.error));
            const idSet = new Set(ids);
            applications = applications.map((a) => (idSet.has(a.id) ? { ...a, assignedTo: bulkClan } : a));
            const { count } = resp.data.data;
            toast.success(`${count} account${count === 1 ? "" : "s"} assigned to ${clanName(bulkClan)}`, {
                description: listNames(accountNames(ids), count),
            });
            clearSelection();
            bulkClan = "";
        } catch (e) {
            toast.error(`Couldn't assign ${ids.length} account${ids.length === 1 ? "" : "s"} to ${clanName(bulkClan)}`, {
                description: errorMessage(e),
            });
            load();
        } finally {
            bulkProcessing = false;
        }
    }

    async function bulkDelete() {
        if (selectedIds.length === 0) return;
        bulkProcessing = true;
        const ids = selectedIds;
        const names = accountNames(ids);
        try {
            const resp = await deleteCwlApplicationsBulk({ body: { ids } });
            if (!resp.data) throw new Error(errorMessage(resp.error));
            const idSet = new Set(ids);
            applications = applications.filter((a) => !idSet.has(a.id));
            total = Math.max(0, total - resp.data.data.count);
            const { count } = resp.data.data;
            toast.success(`${count} CWL application${count === 1 ? "" : "s"} deleted`, { description: listNames(names, count) });
            clearSelection();
        } catch (e) {
            toast.error(`Couldn't delete ${ids.length} CWL application${ids.length === 1 ? "" : "s"}`, { description: errorMessage(e) });
            load();
        } finally {
            bulkProcessing = false;
        }
    }

    const toggleClanFilter = (filter: string) => (clanFilter = clanFilter === filter ? "all" : filter);

    function clearSelection() {
        rowSelection = {};
    }

    const AUTO_SELECT_COUNT = 30;
    function selectFirstUnassigned(count = AUTO_SELECT_COUNT) {
        if (!dataTable) return;
        const picked = dataTable
            .getDisplayedRows()
            .filter((a) => !a.assignedTo)
            .slice(0, count);
        if (picked.length === 0) {
            rowSelection = {};
            toast.info("No unassigned applications to select");
            return;
        }
        rowSelection = Object.fromEntries(picked.map((a) => [String(a.id), true]));
        toast.success(`Selected ${picked.length} unassigned application${picked.length === 1 ? "" : "s"}`, {
            description: "Taken from the top of the list. Sort by weight first to pick by weight.",
        });
    }

    const clanName = (tag: string) => clanNameByTag[normalizeTag(tag)] ?? tag;
    const clanBadge = (tag: string) => clanBadgeByTag[normalizeTag(tag)];

    function accountNames(ids: number[]) {
        const wanted = new Set(ids);
        return applications.filter((a) => wanted.has(a.id)).map((a) => a.cocAccountName);
    }

    function clanLabel(clanTag: string | null | undefined): string {
        if (!clanTag) return "Unassigned";
        return clanOptions.find((o) => o.value === clanTag)?.label ?? clanTag;
    }

    let assignedClanTags = $derived([...new Set(applications.filter((a) => a.assignedTo).map((a) => normalizeTag(a.assignedTo)))]);

    async function loadClanRosters(tags: string[]) {
        const missing = tags.filter((t) => t && !(t in clanRosters));
        if (missing.length === 0) return;
        rostersLoading = true;
        try {
            const results = await Promise.all(
                missing.map(async (tag): Promise<readonly [string, RosterEntry]> => {
                    try {
                        const resp = await getCocClanMembers({ path: { tag } });
                        if (resp.data) {
                            const { items } = resp.data.data.clanMembers;
                            const members = new Map(items.map((m) => [normalizeTag(m.tag), { name: m.name, townHall: m.townHallLevel }]));
                            return [tag, { ok: true, members }];
                        }
                    } catch {}
                    return [tag, { ok: false }];
                }),
            );
            clanRosters = { ...clanRosters, ...Object.fromEntries(results) };
        } finally {
            rostersLoading = false;
        }
    }

    function retryRoster(clanTag: string) {
        const tag = normalizeTag(clanTag);
        const { [tag]: _removed, ...rest } = clanRosters;
        clanRosters = rest;
        loadClanRosters([tag]);
    }

    type JoinStatus = "joined" | "wrong-clan" | "missing" | "error" | "unknown" | "";
    function joinedInfo(app: Application | undefined): { status: JoinStatus; wrongClan: string } {
        if (!app?.assignedTo) return { status: "", wrongClan: "" };
        const assignedTag = normalizeTag(app.assignedTo);
        const accountTag = normalizeTag(app.cocAccountTag);
        const assigned = clanRosters[assignedTag];
        if (assigned?.ok && assigned.members.has(accountTag)) return { status: "joined", wrongClan: "" };
        for (const [tag, entry] of Object.entries(clanRosters)) {
            if (tag === assignedTag || !entry.ok) continue;
            if (entry.members.has(accountTag)) return { status: "wrong-clan", wrongClan: clanNameByTag[tag] ?? tag };
        }
        if (!assigned) return { status: "unknown", wrongClan: "" };
        if (!assigned.ok) return { status: "error", wrongClan: "" };
        return { status: "missing", wrongClan: "" };
    }

    type ClanState = "loading" | "ok" | "error";
    type ClanStat = { clanTag: string; name: string; total: number; joined: number; state: ClanState };
    let clanStats = $derived.by(() => {
        const map = new Map<string, ClanStat>();
        for (const a of applications) {
            if (!a.assignedTo) continue;
            const tag = normalizeTag(a.assignedTo);
            const entry = clanRosters[tag];
            let stat = map.get(tag);
            if (!stat) {
                const state: ClanState = !entry ? "loading" : entry.ok ? "ok" : "error";
                stat = { clanTag: a.assignedTo, name: clanNameByTag[tag] ?? a.assignedTo, total: 0, joined: 0, state };
                map.set(tag, stat);
            }
            stat.total++;
            if (entry?.ok && entry.members.has(normalizeTag(a.cocAccountTag))) stat.joined++;
        }
        return [...map.values()].sort((a, b) => a.name.localeCompare(b.name));
    });
    // Clans are checked as they are now, so an older season would list everyone who moved in since.
    let extrasByClan = $derived.by(() => {
        const extras = new Map<string, ExtraMember[]>();
        if (loadedSeasonId === null || loadedSeasonId !== currentSeasonId) return extras;
        const byTag = new Map(applications.map((a) => [normalizeTag(a.cocAccountTag), a]));
        const rank = (m: ExtraMember) => (m.otherClan ? 2 : m.application ? 1 : 0);
        for (const { clanTag } of clanStats) {
            const roster = clanRosters[normalizeTag(clanTag)];
            if (!roster?.ok) continue;
            const members: ExtraMember[] = [];
            for (const [tag, member] of roster.members) {
                const application = byTag.get(tag);
                const assigned = normalizeTag(application?.assignedTo);
                if (assigned === normalizeTag(clanTag)) continue;
                members.push({ ...member, tag, application, otherClan: assigned ? clanName(assigned) : undefined });
            }
            extras.set(
                clanTag,
                members.sort((a, b) => rank(a) - rank(b)),
            );
        }
        return extras;
    });
    let totalAssigned = $derived(clanStats.reduce((n, s) => n + s.total, 0));
    let totalJoined = $derived(clanStats.reduce((n, s) => n + s.joined, 0));
    let summary = $derived(
        `${displayedCount !== total ? `${displayedCount} of ` : ""}${total} application${total === 1 ? "" : "s"}` +
            (totalAssigned ? `, ${totalJoined} of ${totalAssigned} in their CWL clan` : ""),
    );
    let wrongClanCount = $derived(applications.filter((a) => joinedInfo(a).status === "wrong-clan").length);

    let tableRows = $derived<TableRow[]>(
        displayedApplications.map((a) => {
            const info = joinedInfo(a);
            return { ...a, joinedStatus: info.status, wrongClan: info.wrongClan };
        }),
    );

    async function saveAssignment(app: Application, clanTag: string) {
        const result = await assign(app, clanTag);
        if (result === null) return;
        applications = applications.map((a) => (a.id === app.id ? { ...a, assignedTo: result || null } : a));
    }

    async function saveWeight(app: Application, warWeight: number) {
        if (!Number.isInteger(warWeight) || warWeight < 0) {
            toast.error("War weight has to be a whole number, 0 or more", { description: `Nothing changed for ${app.cocAccountName}` });
            return;
        }
        const previous = app.cocAccountWeight;
        const setWeight = (w: number) =>
            (applications = applications.map((a) => (a.cocAccountId === app.cocAccountId ? { ...a, cocAccountWeight: w } : a)));
        setWeight(warWeight);
        try {
            const resp = await updateCocAccountWarWeight({ path: { id: app.cocAccountId }, body: { warWeight } });
            if (!resp.data) throw new Error(errorMessage(resp.error));
            setWeight(resp.data.data.account.warWeight);
            toast.success(`${app.cocAccountName}: war weight set to ${resp.data.data.account.warWeight.toLocaleString()}`, {
                description: previous != null ? `Was ${previous.toLocaleString()}` : undefined,
            });
        } catch (e) {
            setWeight(previous);
            toast.error(`Couldn't change the war weight of ${app.cocAccountName}`, { description: errorMessage(e) });
        }
    }

    function searchTextFor(a: TableRow): string {
        return [
            a.discordUsername,
            a.discordUserId,
            a.discordNickname,
            a.cocAccountName,
            a.cocAccountTag,
            a.cocAccountClan,
            a.clanName,
            a.preferenceNum,
            a.cocAccountWeight,
            a.appliedAt ? formatDate(a.appliedAt) : "",
            clanLabel(a.assignedTo),
            a.joinedStatus,
            a.wrongClan,
        ]
            .filter((v) => v != null)
            .join(" ");
    }

    const STATUS_LABELS: Record<JoinStatus, string> = {
        "": "Unassigned",
        joined: "In clan",
        "wrong-clan": "Wrong clan",
        missing: "Not in clan",
        error: "Check failed",
        unknown: "Checking",
    };

    const columns: TableColumn<TableRow>[] = [
        {
            accessorKey: "discordUsername",
            header: "Discord",
            size: 220,
            cell: ({ row: { original: a } }) =>
                renderComponent(UserCell, { name: a.discordUsername, image: a.image, discordId: a.discordUserId, role: a.ownerRole }),
        },
        {
            accessorKey: "discordNickname",
            header: "Nickname",
            size: 150,
            sortUndefined: "last",
            cell: ({ getValue }) => renderComponent(CwlNicknameCell, { value: getValue(), loading: nicknamesLoading }),
        },
        {
            accessorKey: "cocAccountName",
            header: "Account",
            size: 312,
            cell: ({ row }) => renderComponent(CocAccountCell, { account: row.original, onOpen: () => accountPanel?.open(accountOf(row.original)) }),
        },
        {
            accessorKey: "cocAccountClan",
            header: "Clan",
            size: 190,
            // Some accounts store the clan name instead of its tag.
            cell: ({ getValue, row: { original: a } }) => {
                const value = getValue();
                if (value && !value.startsWith("#")) return value;
                return renderComponent(ClanCell, { tag: value, name: a.clanName, badge: a.clanBadge });
            },
            meta: {
                filter: "set",
                filterLabel: (tag) => {
                    if (!tag) return "No clan";
                    const name = homeClans.get(normalizeTag(tag))?.clanName;
                    return name ? `${name} (${tag})` : tag;
                },
                filterImage: (tag) => homeClans.get(normalizeTag(tag))?.clanBadge,
            },
        },
        { accessorKey: "preferenceNum", header: "Pref.", size: 90, meta: { filter: "number" } },
        {
            accessorKey: "cocAccountWeight",
            header: "Weight",
            size: 120,
            cell: ({ getValue }) => (getValue() != null ? Number(getValue()).toLocaleString() : ""),
            meta: { filter: "number", edit: { type: "number", commit: saveWeight } },
        },
        {
            accessorKey: "appliedAt",
            header: "Applied",
            size: 180,
            sortFn: "datetime",
            cell: ({ getValue }) => renderSnippet(appliedCell, getValue()),
            meta: { filter: "date" },
        },
        {
            id: "assignedTo",
            accessorFn: (a) => a.assignedTo ?? "",
            header: "Assigned clan",
            size: 260,
            cell: ({ getValue }) => renderSnippet(assignedCell, getValue()),
            meta: {
                filter: "set",
                filterLabel: clanLabel,
                filterImage: clanBadge,
                edit: { type: "select", options: () => clanOptions, commit: saveAssignment },
            },
        },
        {
            accessorKey: "joinedStatus",
            header: "Status",
            size: 150,
            cell: ({ row }) => renderComponent(CwlStatusCell, { status: row.original.joinedStatus, wrongClan: row.original.wrongClan }),
            meta: { filter: "set", filterLabel: (status) => STATUS_LABELS[status as JoinStatus] ?? status },
        },
    ];

    loadClans();
    loadSeasons();
    $effect(() => {
        filterMode; // track
        selectedSeasonValue; // track
        load();
    });
    $effect(() => {
        const tags = assignedClanTags; // track
        untrack(() => loadClanRosters(tags));
    });
</script>

{#snippet appliedCell(value: string | null | undefined)}
    {#if value}
        <span data-tip={formatDateTime(value)}>{formatDate(value)}</span>
    {/if}
{/snippet}

{#snippet assignedCell(clanTag: string)}
    {#if clanTag}
        <span class="flex min-w-0 items-center gap-2.5">
            <ClanBadge src={clanBadge(clanTag)} /><span class="truncate">{clanLabel(clanTag)}</span>
        </span>
    {:else}<Badge content="Unassigned" variant="amber" class="font-medium" />{/if}
{/snippet}

{#snippet extraMembers()}
    <ExtraMembers
        members={extrasByClan.get(clanFilter) ?? []}
        search={searchText}
        onOpen={(account) => accountPanel?.open(account)}
        onRegister={registerExtra}
        onAssign={(application) => saveAssignment(application, clanFilter)}
    />
{/snippet}

<Seo title="CWL Applications" description="Manage CWL applications and assign players to clans" />

<div class="flex size-full flex-col">
    <div class="flex flex-col gap-3 p-4 pb-3 lg:p-6 lg:pb-4">
        <PageHeader title="CWL Applications" subtitleLoading={loading && applications.length === 0}>
            {#snippet subtitle()}
                {summary}
                {#if rostersLoading}<Spinner class="ml-1 inline size-3.5 align-[-0.2em]" />{/if}
                {#if activeFilters}
                    <button
                        type="button"
                        class="ml-1 cursor-pointer rounded-md {TONE_TEXT.blue} outline-none hover:underline focus-visible:ring-2 focus-visible:ring-taupe-400/70"
                        onclick={() => dataTable?.clearFilters()}
                    >
                        Clear {activeFilters} filter{activeFilters === 1 ? "" : "s"}
                    </button>
                {/if}
            {/snippet}
            {#snippet actions()}
                {#if seasonOptions.length > 0}
                    <Select
                        options={seasonOptions}
                        bind:value={selectedSeasonValue}
                        placeholder="Season"
                        aria-label="Season"
                        class="w-full @md:w-48 @md:shrink-0"
                    />
                {/if}
                <Input
                    type="search"
                    placeholder="Search applications"
                    aria-label="Search applications"
                    bind:value={searchText}
                    class="min-w-28 flex-1 @4xl:max-w-72"
                />
                <Button variant="success" onclick={openRegister}><SolarUserPlusRounded class="size-5" />Register</Button>
                <ActionMenu
                    label="More actions"
                    class="size-10 rounded-2xl bg-taupe-800 hover:bg-taupe-700 data-[state=open]:bg-taupe-700"
                    items={[
                        {
                            value: "select",
                            label: `Select first ${AUTO_SELECT_COUNT} unassigned`,
                            icon: SolarChecklistMinimalistic,
                            disabled: unassignedCount === 0,
                        },
                        {
                            value: "csv",
                            label: downloading ? "Exporting CSV…" : "Export as CSV",
                            icon: SolarDownloadMinimalistic,
                            disabled: downloading || displayedCount === 0,
                        },
                    ]}
                    onSelect={(action) => (action === "select" ? selectFirstUnassigned() : downloadCsv())}
                />
            {/snippet}
        </PageHeader>

        {#if loading && applications.length === 0}
            <div class="flex items-center gap-1.5 overflow-hidden" aria-hidden="true">
                {#each { length: 9 }, i (i)}
                    <div class="h-8 w-32 shrink-0 skeleton rounded-xl"></div>
                {/each}
            </div>
        {:else if clanStats.length > 0}
            <FilterChips label="Filter by assigned clan">
                {#if wrongClanCount > 0 || clanFilter === "wrong-clan"}
                    <FilterChip
                        icon={SolarTransferHorizontal}
                        tone="blue"
                        label="In another clan"
                        count={wrongClanCount}
                        active={clanFilter === "wrong-clan"}
                        onclick={() => toggleClanFilter("wrong-clan")}
                    />
                {/if}
                {#each clanStats as stat (stat.clanTag)}
                    <FilterChip
                        label={stat.name}
                        image={stat.state === "ok" ? clanBadge(stat.clanTag) : null}
                        count={stat.state === "ok" ? `${stat.joined}/${stat.total}` : stat.total}
                        extra={extrasByClan.get(stat.clanTag)?.length}
                        icon={stat.state === "loading" ? Spinner : stat.state === "error" ? SolarDangerTriangle : SolarShield}
                        tone={stat.state === "loading" ? "ghost" : stat.state === "error" ? "red" : stat.joined === stat.total ? "green" : "amber"}
                        active={clanFilter === stat.clanTag}
                        onclick={() => toggleClanFilter(stat.clanTag)}
                    />
                    {#if stat.state === "error"}
                        <Button size="sm" class="-ml-1 px-2.5" onclick={() => retryRoster(stat.clanTag)}>
                            <SolarRefresh class="size-4" />Check again
                        </Button>
                    {/if}
                {/each}
            </FilterChips>
        {/if}
    </div>

    <div class="min-h-0 flex-1">
        <DataTable
            bind:this={dataTable}
            data={tableRows}
            {columns}
            {loading}
            getRowId={(a) => String(a.id)}
            selectable
            bind:rowSelection
            sorting={[{ id: "appliedAt", desc: true }]}
            search={searchText}
            searchText={searchTextFor}
            emptyText={applications.length ? "No applications match" : "No sign-ups this season"}
            emptyHint={applications.length ? "Try another search or clear the filters." : "Accounts show up here as members sign up for CWL."}
            emptyIcon={applications.length ? undefined : SolarCupStar}
            rowClass={(a) => accountPanel?.isOpenFor(a.cocAccountId) && "bg-taupe-900"}
            footer={extrasByClan.get(clanFilter)?.length ? extraMembers : undefined}
        />
    </div>

    {#if selectedIds.length > 0}
        <FrameBar label="Selected applications">
            <span class="mr-auto text-sm font-medium text-taupe-100 tabular-nums">{selectedIds.length} selected</span>
            <Select
                bind:value={bulkClan}
                options={bulkClanOptions}
                placeholder="Assign to a clan"
                aria-label="Assign to a clan"
                class="order-last w-full sm:order-none sm:w-72"
            />
            <Button variant="success" disabled={bulkProcessing || !bulkClan} onclick={bulkAssign}>
                {#if bulkProcessing}<Spinner class="size-5" />{:else}<SolarCheck class="size-5" />{/if}
                Assign
            </Button>
            {#if data.canDelete}
                <ConfirmationDialog
                    title="Delete {selectedIds.length} application{selectedIds.length === 1 ? '' : 's'}?"
                    description="They're deleted permanently. This cannot be undone."
                    confirmText="Delete"
                    tone="danger"
                    onConfirm={bulkDelete}
                >
                    <Button variant="ghost-danger" class="px-2.5 sm:px-4" disabled={bulkProcessing}>
                        <SolarTrashBinTrash class="size-5" /><span class="sr-only sm:not-sr-only">Delete</span>
                    </Button>
                </ConfirmationDialog>
            {/if}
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

<Dialog
    bind:open={registerOpen}
    title="Register for CWL"
    description="For members who missed the signups. Their Discord and Clash of Clans accounts have to be linked already."
    confirmText="Register"
    confirmDisabled={$registering}
    onConfirm={() => submitForm(registerForm)}
>
    <form {@attach registerAttach} method="POST" class="flex flex-col gap-4">
        <Field form={registerForm} name="userId" label="Member">
            {#snippet children(props)}
                <UserCombobox
                    {...props}
                    bind:value={() => registerMember, (member) => setRegisterMember(member)}
                    search={searchUsers}
                    placeholder="Name or Discord ID"
                    disabled={$registering}
                />
            {/snippet}
        </Field>
        <Field form={registerForm} name="tag" label="Clash of Clans account">
            {#snippet children(props)}
                <Select
                    {...props}
                    options={registerAccountOptions}
                    bind:value={$registerValues.tag}
                    placeholder={!registerMember
                        ? "Pick a member first"
                        : accountsStatus === "loading"
                          ? "Loading accounts…"
                          : accountsStatus === "failed"
                            ? "Couldn't load their accounts"
                            : linkedAccounts.length === 0
                              ? "No linked accounts"
                              : "Pick an account"}
                    disabled={$registering || linkedAccounts.length === 0}
                />
            {/snippet}
        </Field>
        {#if accountsStatus === "failed"}
            <Button size="sm" class="-mt-2 self-start" onclick={() => loadLinkedAccounts(registerMember)}>
                <SolarRefresh class="size-4" />Try again
            </Button>
        {/if}
        <div class="grid grid-cols-2 items-start gap-3">
            <Field form={registerForm} name="preferenceNum" label="Preference">
                {#snippet children(props)}
                    <Input {...props} type="number" min={1} max={99} bind:value={$registerValues.preferenceNum} disabled={$registering} />
                {/snippet}
            </Field>
            <Field form={registerForm} name="seasonId" label="Season">
                {#snippet children(props)}
                    <Select {...props} options={seasonOptions} bind:value={$registerValues.seasonId} placeholder="Season" disabled={$registering} />
                {/snippet}
            </Field>
        </div>
        <Field form={registerForm} name="clanTag" label="Assign to">
            {#snippet children(props)}
                <Select {...props} options={clanOptions} bind:value={$registerValues.clanTag} placeholder="Unassigned" disabled={$registering} />
            {/snippet}
        </Field>
        <FormError form={registerForm} />
        <input type="submit" hidden />
    </form>
</Dialog>

<CocAccountPanel
    bind:this={accountPanel}
    onChanged={load}
    onPlayer={(id, { townHallLevel: townHall }) => (applications = applications.map((a) => (a.cocAccountId === id ? { ...a, townHall } : a)))}
/>
