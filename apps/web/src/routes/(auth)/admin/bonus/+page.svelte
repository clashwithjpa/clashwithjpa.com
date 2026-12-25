<script lang="ts">
    import CocAccountPanel from "#lib/components/CocAccountPanel.svelte";
    import BonusSeasonsCell from "#lib/components/grid/BonusSeasonsCell.svelte";
    import ClanCell from "#lib/components/grid/ClanCell.svelte";
    import CocAccountCell from "#lib/components/grid/CocAccountCell.svelte";
    import CwlAttacksCell from "#lib/components/grid/CwlAttacksCell.svelte";
    import CwlFlagsCell from "#lib/components/grid/CwlFlagsCell.svelte";
    import CwlNicknameCell from "#lib/components/grid/CwlNicknameCell.svelte";
    import CwlStarsCell from "#lib/components/grid/CwlStarsCell.svelte";
    import FilterChip from "#lib/components/grid/FilterChip.svelte";
    import FilterChips from "#lib/components/grid/FilterChips.svelte";
    import UserCell from "#lib/components/grid/UserCell.svelte";
    import ActionMenu from "#lib/components/ui/ActionMenu.svelte";
    import Input from "#lib/components/ui/Input.svelte";
    import PageHeader from "#lib/components/ui/PageHeader.svelte";
    import Select, { type Option } from "#lib/components/ui/Select.svelte";
    import Seo from "#lib/components/ui/Seo.svelte";
    import Spinner from "#lib/components/ui/Spinner.svelte";
    import DataTable from "#lib/components/ui/table/DataTable.svelte";
    import type { TableColumn } from "#lib/components/ui/table/features.js";
    import { TONE_TEXT } from "#lib/components/ui/tones.js";
    import { loadGuildNicknames } from "#lib/discordNicknames.js";
    import { toast } from "#lib/toast.js";
    import { errorMessage, formatRelativeTime } from "#lib/utils.js";
    import { normalizeTag } from "#lib/utils/game.js";
    import {
        assignCwlApplication,
        getBonusData,
        getBonusLedger,
        getCwlSeasons,
        getCwlStats,
        getJpaCwlClans,
        setUserSeasonBonus,
        updateCocAccountStats,
        type GetBonusDataResponse,
        type GetCwlSeasonsResponse,
        type GetCwlStatsResponse,
    } from "@repo/clashofclans-client";
    import { renderComponent, renderSnippet, type SortingState } from "@tanstack/svelte-table";
    import SolarCheckCircle from "~icons/solar/check-circle-bold-duotone";
    import SolarCloseCircle from "~icons/solar/close-circle-bold-duotone";
    import SolarDownloadMinimalistic from "~icons/solar/download-minimalistic-bold-duotone";
    import SolarMedal from "~icons/solar/medal-ribbon-star-bold-duotone";
    import SolarShield from "~icons/solar/shield-bold-duotone";

    type BonusRow = GetBonusDataResponse["data"]["rows"][number] & { discordNickname?: string };
    type Season = GetCwlSeasonsResponse["data"]["seasons"][number];
    type CwlStat = GetCwlStatsResponse["data"]["stats"][number];
    type CwlClanRecord = GetCwlStatsResponse["data"]["clans"][number];
    type Row = BonusRow & {
        bonusSeasonIds: number[];
        cwlAttacks?: number;
        cwlStars?: number;
        cwlDetails?: CwlStat["details"];
        cwlStealRounds?: number[];
        cwlMissed?: number;
        cwlBenched?: number;
        cwlZeroStars?: number;
    };

    let rows = $state<Row[]>([]);
    let seasons = $state<Season[]>([]);
    let currentSeasonId = $state<number | null>(null);
    let currentSeasonName = $derived(seasons.find((s) => s.id === currentSeasonId)?.name ?? null);
    let pastSeasons = $derived(seasons.filter((s) => s.id !== currentSeasonId));
    let selectedSeasonValue = $state("");
    let seasonOptions = $derived<Option[]>(seasons.map((s) => ({ label: s.name, value: String(s.id) })));
    let total = $state(0);
    let loading = $state(true);
    let nicknamesLoading = $state(false);
    let nicknameLoadId = 0;
    let downloading = $state(false);
    let cwlFetchedAt = $state<number | null>(null);
    let searchText = $state("");
    let dataTable = $state<ReturnType<typeof DataTable<Row>> | null>(null);
    let displayedCount = $derived(dataTable?.getDisplayedCount() ?? 0);
    let activeFilters = $derived(dataTable?.getActiveFilterCount() ?? 0);
    let sorting = $state<SortingState>([{ id: "totalDonated", desc: true }]);

    const isEligible = (r: Row) => (r.cwlAttacks ?? 0) >= 7 && r.preferenceNum === 1;

    // Flags mirror the old bonus sheet. B2B: a bonus in 3+ of the 6 seasons before this one.
    const B2B_WINDOW = 6;
    const B2B_MIN = 3;
    let b2bSeasonIds = $derived.by(() => {
        const i = seasons.findIndex((s) => s.id === currentSeasonId);
        return new Set(seasons.slice(i + 1, i + 1 + B2B_WINDOW).map((s) => s.id));
    });
    function b2bCount(r: Row) {
        const n = r.bonusSeasonIds.filter((id) => b2bSeasonIds.has(id)).length;
        return n >= B2B_MIN ? n : 0;
    }

    // Star steal: with 8★ already, hitting a base more than STEAL_REACH places below while one within reach was still untouched.
    const STEAL_REACH = 2;
    function isStarSteal(d: CwlStat["details"][number], starsBefore: number) {
        const reach = d.position + STEAL_REACH;
        return starsBefore >= 8 && d.defenderPosition > reach && d.firstOpenPosition != null && d.firstOpenPosition <= reach;
    }
    function starStealRounds(details: CwlStat["details"]) {
        let starsBefore = 0;
        const rounds: number[] = [];
        for (const d of [...details].sort((a, b) => a.round - b.round)) {
            if (isStarSteal(d, starsBefore)) rounds.push(d.round);
            starsBefore += d.stars;
        }
        return rounds;
    }

    // A clan's top donors, up to its bonus count (6 + war wins). It's a hint, not a pick.
    const BONUS_BASE = 6;
    let cwlRecords = $state<Map<string, CwlClanRecord> | null>(null);
    const bonusCount = (clanTag: string) => BONUS_BASE + (cwlRecords?.get(normalizeTag(clanTag))?.wins ?? 0);
    let topDonorIds = $derived.by(() => {
        const ids = new Set<number>();
        if (!cwlRecords) return ids;
        const byClan = new Map<string, Row[]>();
        for (const r of rows) {
            if (!r.assignedTo || !isEligible(r)) continue;
            byClan.set(r.assignedTo, [...(byClan.get(r.assignedTo) ?? []), r]);
        }
        for (const [tag, list] of byClan) {
            list.sort((a, b) => b.totalDonated - a.totalDonated)
                .slice(0, bonusCount(tag))
                .forEach((r) => ids.add(r.id));
        }
        return ids;
    });

    let clanFilter = $state("");
    let eligibleFilter = $state<boolean | null>(null);
    const matchesClan = (r: Row) => !clanFilter || r.assignedTo === clanFilter;
    const matchesEligible = (r: Row) => eligibleFilter === null || isEligible(r) === eligibleFilter;
    let filteredRows = $derived(rows.filter((r) => matchesClan(r) && matchesEligible(r)));
    let clanBadges = $derived.by(() => {
        const counts = new Map<string, number>();
        for (const r of rows) {
            if (!r.assignedTo) continue;
            counts.set(r.assignedTo, (counts.get(r.assignedTo) ?? 0) + (matchesEligible(r) ? 1 : 0));
        }
        return [...counts.entries()]
            .map(([tag, count]) => ({ tag, name: cwlClanNameByTag[normalizeTag(tag)] ?? tag, count }))
            .sort((a, b) => a.name.localeCompare(b.name));
    });
    let eligibleCounts = $derived.by(() => {
        const inClan = rows.filter(matchesClan);
        const eligible = inClan.filter(isEligible).length;
        return { eligible, notEligible: inClan.length - eligible };
    });

    let homeClans = $derived(new Map(rows.filter((r) => r.clanName).map((r) => [normalizeTag(r.cocAccountClan), r])));
    let cwlClanOptions = $state<Option[]>([{ label: "Unassigned", value: "", tone: "amber" }]);
    let cwlClanNameByTag = $state<Record<string, string>>({});
    let cwlClanBadgeByTag = $state<Record<string, string | null>>({});

    let accountPanel = $state<CocAccountPanel>();
    const openAccount = (row: Row) => accountPanel?.open({ ...row, id: row.cocAccountId, name: row.cocAccountName });

    type StatField = "totalDonated" | "totalReceived";

    const clanName = (tag: string) => cwlClanNameByTag[normalizeTag(tag)] ?? tag;
    const cwlClanBadge = (tag: string) => cwlClanBadgeByTag[normalizeTag(tag)];

    function clanLabel(clanTag: string | null | undefined): string {
        if (!clanTag) return "Unassigned";
        return cwlClanOptions.find((o) => o.value === clanTag)?.label ?? clanTag;
    }

    const groupByClan = (r: Row) => r.assignedTo ?? "";
    const compareClans = (a: string, b: string) => (a === "" ? 1 : b === "" ? -1 : clanLabel(a).localeCompare(clanLabel(b)));

    function searchTextFor(r: Row): string {
        return [
            r.discordUsername,
            r.discordUserId,
            r.discordNickname,
            r.cocAccountName,
            r.cocAccountTag,
            r.clanName,
            r.cocAccountClan,
            r.preferenceNum,
            clanLabel(r.assignedTo),
            r.totalDonated,
            r.totalReceived,
            r.cwlAttacks,
            r.cwlStars,
            b2bCount(r) ? "b2b" : null,
            r.cwlStealRounds?.length ? "star steal" : null,
            r.cwlMissed ? "missed" : null,
            r.cwlBenched ? "benched" : null,
            r.cwlZeroStars ? "0★ zero star" : null,
            topDonorIds.has(r.id) ? "top donor" : null,
        ]
            .filter((v) => v != null)
            .join(" ");
    }

    function patchRows(match: (r: Row) => boolean, patch: (r: Row) => Partial<Row>) {
        rows = rows.map((r) => (match(r) ? { ...r, ...patch(r) } : r));
    }

    async function loadCwlClans() {
        try {
            const resp = await getJpaCwlClans({});
            if (resp.data) {
                const clans = Object.values(resp.data.data.clans);
                cwlClanOptions = [
                    { label: "Unassigned", value: "", tone: "amber" },
                    ...clans.map((c) => ({ label: `${c.clanName} (${c.clanTag})`, value: c.clanTag, icon: c.clanBadge ?? SolarShield })),
                ];
                cwlClanNameByTag = Object.fromEntries(clans.map((c) => [normalizeTag(c.clanTag), c.clanName]));
                cwlClanBadgeByTag = Object.fromEntries(clans.map((c) => [normalizeTag(c.clanTag), c.clanBadge]));
            }
        } catch {}
    }

    async function load(seasonId?: number) {
        loading = true;
        try {
            const [bd, bl, ss] = await Promise.all([getBonusData({ query: { seasonId } }), getBonusLedger({}), getCwlSeasons({})]);
            if (!bd.data) {
                toast.error("Failed to load bonus data", { description: errorMessage(bd.error) });
                return;
            }
            seasons = ss.data ? ss.data.data.seasons : [];
            const seasonsByUser = new Map<string, number[]>();
            if (bl.data) {
                for (const b of bl.data.data.bonuses) {
                    const list = seasonsByUser.get(b.discordUserId) ?? [];
                    list.push(b.seasonId);
                    seasonsByUser.set(b.discordUserId, list);
                }
            }
            rows = bd.data.data.rows.map((r) => ({
                ...r,
                bonusSeasonIds: seasonsByUser.get(r.discordUserId) ?? [],
            }));
            total = bd.data.data.total;
            currentSeasonId = bd.data.data.seasonId;
            selectedSeasonValue = currentSeasonId != null ? String(currentSeasonId) : "";
            restoreCwlStats();
            if (cwlFetchedAt == null || Date.now() - cwlFetchedAt > CWL_STALE_MS) fetchCwlStats();
        } catch (error) {
            toast.error("Failed to load bonus data", { description: error instanceof Error ? error.message : undefined });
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
            rows = rows.map((r) => ({ ...r, discordNickname: nicknames[r.discordUserId] }));
        } finally {
            if (id === nicknameLoadId) nicknamesLoading = false;
        }
    }

    const CWL_CACHE_KEY = "jpa:bonus-cwl-stats:v3";
    const CWL_STALE_MS = 10 * 60 * 1000;
    type CwlCache = Record<string, { fetchedAt: number; stats: CwlStat[]; clans: CwlClanRecord[] }>;

    function readCwlCache(): CwlCache {
        try {
            return JSON.parse(sessionStorage.getItem(CWL_CACHE_KEY) ?? "{}") as CwlCache;
        } catch {
            return {};
        }
    }

    function applyCwlStats(stats: CwlStat[], clans: CwlClanRecord[]) {
        const byTag = new Map(stats.map((s) => [normalizeTag(s.tag), s]));
        const records = new Map(clans.map((c) => [normalizeTag(c.tag), c]));
        cwlRecords = records;
        rows = rows.map((r) => {
            const s = byTag.get(normalizeTag(r.cocAccountTag));
            const details = s?.details ?? [];
            const lineup = s?.rounds ?? [];
            const attacked = new Set(details.map((d) => d.round));
            // Members who never made a lineup count against the clan they were assigned to.
            const record = records.get(normalizeTag(s?.clanTag ?? r.assignedTo));
            return {
                ...r,
                cwlAttacks: s?.attacks ?? 0,
                cwlStars: s?.stars ?? 0,
                cwlDetails: details,
                cwlStealRounds: starStealRounds(details),
                cwlMissed: lineup.filter((round) => !attacked.has(round)).length,
                cwlBenched: record ? Math.max(0, record.endedRounds.length - lineup.length) : 0,
                cwlZeroStars: details.filter((d) => d.stars === 0).length,
            };
        });
    }

    function restoreCwlStats() {
        const cached = readCwlCache()[String(currentSeasonId)];
        cwlFetchedAt = cached?.fetchedAt ?? null;
        if (cached) applyCwlStats(cached.stats, cached.clans);
        else cwlRecords = null;
    }

    let fetchingCwl = $state(false);
    let summary = $derived(
        `${displayedCount !== total ? `${displayedCount} of ` : ""}${total} entr${total === 1 ? "y" : "ies"}` +
            (fetchingCwl ? ", fetching attacks…" : cwlFetchedAt ? `, attacks from ${formatRelativeTime(new Date(cwlFetchedAt))}` : ""),
    );
    let cwlLoadId = 0;

    // The cache is written even if the page was left or the season changed. The rows only take it if they're still on that season.
    async function fetchCwlStats() {
        const id = ++cwlLoadId;
        const seasonId = currentSeasonId;
        fetchingCwl = true;
        try {
            const resp = await getCwlStats({ query: { seasonId: seasonId ?? undefined } });
            if (!resp.data) throw new Error(errorMessage(resp.error));
            const fetchedAt = Date.now();
            try {
                sessionStorage.setItem(
                    CWL_CACHE_KEY,
                    JSON.stringify({
                        ...readCwlCache(),
                        [String(seasonId)]: { fetchedAt, stats: resp.data.data.stats, clans: resp.data.data.clans },
                    }),
                );
            } catch {
                // Storage full or blocked; the rows below still get the stats.
            }
            if (id !== cwlLoadId) return;
            cwlFetchedAt = fetchedAt;
            applyCwlStats(resp.data.data.stats, resp.data.data.clans);
        } catch (error) {
            if (id === cwlLoadId) toast.error("Failed to fetch CWL stats", { description: error instanceof Error ? error.message : undefined });
        } finally {
            if (id === cwlLoadId) fetchingCwl = false;
        }
    }

    async function assign(row: Row, clanTag: string) {
        const previous = row.assignedTo;
        patchRows(
            (r) => r.id === row.id,
            () => ({ assignedTo: clanTag || null }),
        );
        try {
            const resp = await assignCwlApplication({ path: { id: row.id }, body: { clanTag: clanTag || null } });
            if (!resp.data) throw new Error(errorMessage(resp.error));
            patchRows(
                (r) => r.id === row.id,
                () => ({ assignedTo: resp.data.data.application.assignedTo ?? null }),
            );
            const before = previous ? `Was in ${clanName(previous)}` : undefined;
            toast.success(clanTag ? `${row.cocAccountName} assigned to ${clanName(clanTag)}` : `${row.cocAccountName} is unassigned`, {
                description: before,
            });
        } catch (error) {
            patchRows(
                (r) => r.id === row.id,
                () => ({ assignedTo: previous }),
            );
            toast.error(`Couldn't move ${row.cocAccountName}`, { description: errorMessage(error) });
        }
    }

    async function saveStat(row: Row, field: StatField, label: string, n: number) {
        if (!Number.isInteger(n) || n < 0) {
            toast.error(`${label} has to be a whole number, 0 or more`, { description: `Nothing changed for ${row.cocAccountName}` });
            return;
        }
        const previous = row[field];
        const sameAccount = (r: Row) => r.cocAccountId === row.cocAccountId;
        patchRows(sameAccount, () => ({ [field]: n }));
        try {
            const resp = await updateCocAccountStats({ path: { id: row.cocAccountId }, body: { [field]: n } });
            if (!resp.data) throw new Error(errorMessage(resp.error));
            patchRows(sameAccount, () => ({ [field]: (resp.data.data.account as Record<string, unknown>)[field] as number }));
            toast.success(`${row.cocAccountName}: ${label.toLowerCase()} set to ${n.toLocaleString()}`, {
                description: previous != null ? `Was ${previous.toLocaleString()}` : undefined,
            });
        } catch (error) {
            patchRows(sameAccount, () => ({ [field]: previous }));
            toast.error(`Couldn't change ${label.toLowerCase()} for ${row.cocAccountName}`, { description: errorMessage(error) });
        }
    }

    function csvCell(value: unknown): string {
        const s = value == null ? "" : String(value);
        return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    }

    const CSV_COLUMNS: { header: string; field: keyof BonusRow }[] = [
        { header: "Discord", field: "discordUsername" },
        { header: "Nickname", field: "discordNickname" },
        { header: "Discord ID", field: "discordUserId" },
        { header: "Account", field: "cocAccountName" },
        { header: "Tag", field: "cocAccountTag" },
        { header: "Clan", field: "cocAccountClan" },
        { header: "Preference", field: "preferenceNum" },
        { header: "Assigned Clan", field: "assignedTo" },
        { header: "Town Hall", field: "townHall" },
        { header: "Total Donated", field: "totalDonated" },
        { header: "Total Received", field: "totalReceived" },
    ];

    function downloadCsv() {
        downloading = true;
        try {
            const lines = [
                [...CSV_COLUMNS.map((c) => csvCell(c.header)), ...seasons.map((s) => csvCell(s.name))].join(","),
                ...rows.map((r) =>
                    [
                        ...CSV_COLUMNS.map((c) => {
                            if (c.field === "cocAccountClan") return csvCell(r.clanName ?? r.cocAccountClan ?? "");
                            if (c.field === "assignedTo")
                                return csvCell(r.assignedTo ? (cwlClanNameByTag[normalizeTag(r.assignedTo)] ?? r.assignedTo) : "");
                            return csvCell(r[c.field]);
                        }),
                        ...seasons.map((s) => (r.bonusSeasonIds.includes(s.id) ? "TRUE" : "FALSE")),
                    ].join(","),
                ),
            ];
            const blob = new Blob([lines.join("\n")], { type: "text/csv;charset=utf-8;" });
            const url = URL.createObjectURL(blob);
            const a = document.createElement("a");
            a.href = url;
            a.download = `cwl-bonus-${new Date().toISOString().slice(0, 10)}.csv`;
            a.click();
            URL.revokeObjectURL(url);
            toast.success(`Exported ${rows.length} row${rows.length === 1 ? "" : "s"}`);
        } catch (error) {
            toast.error("Failed to export CSV", { description: error instanceof Error ? error.message : undefined });
        } finally {
            downloading = false;
        }
    }

    const formatNumber = (value: unknown) => (value != null ? Number(value).toLocaleString() : "");

    async function toggleBonus(data: Row, seasonId: number, selected: boolean) {
        const discordUserId = data.discordUserId;
        const seasonName = seasons.find((s) => s.id === seasonId)?.name ?? "Season";
        const apply = (sel: boolean) =>
            patchRows(
                (r) => r.discordUserId === discordUserId,
                (r) => ({ bonusSeasonIds: sel ? [...new Set([...r.bonusSeasonIds, seasonId])] : r.bonusSeasonIds.filter((x) => x !== seasonId) }),
            );
        apply(selected);
        try {
            const resp = await setUserSeasonBonus({ body: { discordUserId, seasonId, cocAccountTag: data.cocAccountTag, selected } });
            if (!resp.data) throw new Error(errorMessage(resp.error));
            toast.success(`${seasonName} bonus ${selected ? "given to" : "taken from"} ${data.discordUsername}`, {
                description: `For ${data.cocAccountName}`,
            });
        } catch (error) {
            apply(!selected);
            toast.error(`Couldn't change the ${seasonName} bonus for ${data.discordUsername}`, { description: errorMessage(error) });
        }
    }

    const PAST_SEASON_LIMIT = 6;
    const seasonsWidth = (list: Season[]) => Math.max(120, 24 + list.reduce((w, s) => w + 46 + s.name.length * 7.5, 0));

    function statColumn(field: StatField, header: string, size: number): TableColumn<Row> {
        return {
            accessorKey: field,
            header,
            size,
            cell: ({ getValue }) => formatNumber(getValue()),
            meta: { filter: "number", edit: { type: "number", commit: (row: Row, n: number) => saveStat(row, field, header, n) } },
        };
    }

    const hasBonus = (r: Row) => currentSeasonId != null && r.bonusSeasonIds.includes(currentSeasonId);

    let columns = $derived<TableColumn<Row>[]>([
        ...(currentSeasonId != null
            ? [
                  {
                      id: "thisSeasonBonus",
                      header: "Bonus",
                      size: 90,
                      minSize: 90,
                      enableSorting: false,
                      enableResizing: false,
                      cell: ({ row }) => renderSnippet(bonusCheckbox, row.original),
                      meta: { cellClass: "px-0" },
                  } satisfies TableColumn<Row>,
              ]
            : []),
        {
            accessorKey: "discordUsername",
            header: "Discord",
            size: 220,
            cell: ({ row: { original: r } }) =>
                renderComponent(UserCell, { name: r.discordUsername, image: r.image, discordId: r.discordUserId, role: r.ownerRole }),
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
            size: 300,
            cell: ({ row }) =>
                renderComponent(CocAccountCell, {
                    account: row.original,
                    eligible: isEligible(row.original),
                    onOpen: () => openAccount(row.original),
                }),
        },
        {
            accessorKey: "cocAccountClan",
            header: "Clan",
            size: 190,
            cell: ({ row: { original: r } }) => renderComponent(ClanCell, { tag: r.cocAccountClan, name: r.clanName, badge: r.clanBadge }),
            meta: {
                filter: "set",
                filterLabel: (tag) => {
                    if (!tag) return "No clan";
                    const name = homeClans.get(normalizeTag(tag))?.clanName;
                    // Some accounts store the clan name instead of its tag.
                    return name ? `${name} (${tag})` : tag;
                },
                filterImage: (tag) => homeClans.get(normalizeTag(tag))?.clanBadge,
            },
        },
        { accessorKey: "preferenceNum", header: "Pref.", size: 90, meta: { filter: "number" } },
        {
            id: "assignedTo",
            accessorFn: (r) => r.assignedTo ?? "",
            header: "Assigned clan",
            size: 200,
            cell: ({ getValue }) =>
                renderComponent(ClanCell, {
                    tag: getValue(),
                    name: cwlClanNameByTag[normalizeTag(getValue())] ?? null,
                    badge: cwlClanBadge(getValue()),
                    empty: "Unassigned",
                    emptyTone: "amber",
                    copyable: false,
                }),
            meta: {
                filter: "set",
                filterLabel: clanLabel,
                filterImage: cwlClanBadge,
                edit: { type: "select", options: () => cwlClanOptions, commit: assign },
            },
        },
        statColumn("totalDonated", "Donated", 140),
        statColumn("totalReceived", "Received", 140),
        {
            accessorKey: "cwlAttacks",
            header: "CWL attacks",
            size: 130,
            sortUndefined: "last",
            cell: ({ row }) => renderComponent(CwlAttacksCell, { attacks: row.original.cwlAttacks, loading: fetchingCwl }),
            meta: { filter: "number" },
        },
        {
            accessorKey: "cwlStars",
            header: "CWL stars",
            size: 120,
            sortUndefined: "last",
            cell: ({ row }) =>
                renderComponent(CwlStarsCell, {
                    stars: row.original.cwlStars ?? null,
                    loading: fetchingCwl,
                    attacks: row.original.cwlAttacks,
                    details: row.original.cwlDetails,
                    stealRounds: row.original.cwlStealRounds,
                }),
        },
        {
            id: "flags",
            header: "Flags",
            size: 280,
            enableSorting: false,
            cell: ({ row }) =>
                renderComponent(CwlFlagsCell, {
                    topDonorOf: topDonorIds.has(row.original.id) && row.original.assignedTo ? bonusCount(row.original.assignedTo) : 0,
                    b2b: b2bCount(row.original),
                    strikes: row.original.strikes,
                    missed: row.original.cwlMissed ?? 0,
                    zeroStars: row.original.cwlZeroStars ?? 0,
                    starSteals: row.original.cwlStealRounds?.length ?? 0,
                    benched: row.original.cwlBenched ?? 0,
                    loading: fetchingCwl && row.original.cwlStealRounds == null,
                }),
        },
        {
            id: "pastBonuses",
            header: "Past bonuses",
            size: seasonsWidth(pastSeasons.slice(0, PAST_SEASON_LIMIT)) + (pastSeasons.length > PAST_SEASON_LIMIT ? 90 : 0),
            enableSorting: false,
            cell: ({ row }) =>
                renderComponent(BonusSeasonsCell, {
                    seasons: pastSeasons,
                    limit: PAST_SEASON_LIMIT,
                    awarded: row.original.bonusSeasonIds,
                    onToggle: (seasonId: number, selected: boolean) => toggleBonus(row.original, seasonId, selected),
                }),
        },
    ]);

    load();
    loadCwlClans();
</script>

{#snippet bonusCheckbox(row: Row)}
    <Input
        type="checkbox"
        class="mx-auto"
        checked={hasBonus(row)}
        onclick={() => toggleBonus(row, currentSeasonId!, !hasBonus(row))}
        aria-label="Award {currentSeasonName ?? 'this season'} bonus to {row.discordUsername}"
    />
{/snippet}

<Seo title="CWL Bonus" description="Assign CWL bonuses and review linked account stats." />

<div class="flex size-full flex-col">
    <div class="flex flex-col gap-3 p-4 pb-3 lg:p-6 lg:pb-4">
        <PageHeader title="CWL Bonus" subtitleLoading={loading}>
            {#snippet subtitle()}
                {summary}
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
                        onValueChange={(v) => load(Number(v))}
                        placeholder="Season"
                        aria-label="Season"
                        disabled={loading}
                        class="w-full @md:w-48 @md:shrink-0"
                    />
                {/if}
                <Input
                    type="search"
                    placeholder="Search bonuses"
                    aria-label="Search bonuses"
                    bind:value={searchText}
                    class="min-w-36 flex-1 @4xl:max-w-80"
                />
                <ActionMenu
                    label="More actions"
                    class="size-10 rounded-2xl bg-taupe-800 hover:bg-taupe-700 data-[state=open]:bg-taupe-700"
                    items={[
                        {
                            value: "csv",
                            label: downloading ? "Exporting CSV…" : "Export as CSV",
                            icon: SolarDownloadMinimalistic,
                            disabled: downloading || rows.length === 0,
                        },
                    ]}
                    onSelect={downloadCsv}
                />
            {/snippet}
        </PageHeader>

        {#if !loading && seasons.length === 0}
            <p class="text-sm text-taupe-400">
                There's no CWL season yet. <a href="/admin/settings" class="{TONE_TEXT.blue} hover:underline">Create one in settings</a> to start awarding
                bonuses.
            </p>
        {/if}

        {#if loading}
            <div class="flex items-center gap-1.5 overflow-hidden" aria-hidden="true">
                {#each { length: 9 }, i (i)}
                    <div class="h-8 w-32 shrink-0 skeleton rounded-xl"></div>
                {/each}
            </div>
        {:else if rows.length > 0}
            <FilterChips label="Filter bonuses">
                <FilterChip
                    icon={fetchingCwl ? Spinner : SolarCheckCircle}
                    tone="green"
                    label="Eligible"
                    count={eligibleCounts.eligible}
                    active={eligibleFilter === true}
                    onclick={() => (eligibleFilter = eligibleFilter === true ? null : true)}
                />
                <FilterChip
                    icon={fetchingCwl ? Spinner : SolarCloseCircle}
                    tone="red"
                    label="Not eligible"
                    count={eligibleCounts.notEligible}
                    active={eligibleFilter === false}
                    onclick={() => (eligibleFilter = eligibleFilter === false ? null : false)}
                />
                {#each clanBadges as c, i (c.tag)}
                    <FilterChip
                        label={c.name}
                        image={cwlClanBadge(c.tag)}
                        count={c.count}
                        tone="blue"
                        active={clanFilter === c.tag}
                        onclick={() => (clanFilter = clanFilter === c.tag ? "" : c.tag)}
                        class={i === 0 ? "ml-4" : ""}
                    />
                {/each}
            </FilterChips>
        {/if}
    </div>

    <div class="min-h-0 flex-1">
        <DataTable
            bind:this={dataTable}
            data={filteredRows}
            {columns}
            getRowId={(r) => String(r.id)}
            {loading}
            bind:sorting
            search={searchText}
            searchText={searchTextFor}
            groupBy={groupByClan}
            groupCompare={compareClans}
            emptyText={rows.length ? "No entries match" : "Nobody to award yet"}
            emptyHint={rows.length ? "Try another search or clear the filters." : "Accounts signed up for this season's CWL are listed here."}
            emptyIcon={rows.length ? undefined : SolarMedal}
            rowClass={(r) => (hasBonus(r) ? "*:bg-emerald-500/10" : accountPanel?.isOpenFor(r.cocAccountId) && "bg-taupe-900")}
        />
    </div>
</div>

<CocAccountPanel
    bind:this={accountPanel}
    onChanged={() => load(currentSeasonId ?? undefined)}
    onPlayer={(id, { townHallLevel: townHall }) =>
        patchRows(
            (r) => r.cocAccountId === id,
            () => ({ townHall }),
        )}
/>
