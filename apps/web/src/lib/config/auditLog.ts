import type { Option } from "#lib/components/ui/Select.svelte";
import type { Tone } from "#lib/components/ui/tones.js";
import type { Role } from "#lib/config/roles.js";
import type { GetAuditLogResponse } from "@repo/clashofclans-client";
import type { Component } from "svelte";
import SolarAdd from "~icons/solar/add-linear";
import SolarArrowRight from "~icons/solar/arrow-right-linear";
import SolarBellBing from "~icons/solar/bell-bing-bold-duotone";
import SolarCalendarCheck from "~icons/solar/calendar-check-bold-duotone";
import SolarCalendarMinimalistic from "~icons/solar/calendar-minimalistic-bold-duotone";
import SolarCalendarX from "~icons/solar/calendar-x-bold-duotone";
import SolarCheck from "~icons/solar/check-linear";
import SolarClockCircle from "~icons/solar/clock-circle-bold-duotone";
import SolarClose from "~icons/solar/close-linear";
import SolarCupStar from "~icons/solar/cup-star-bold-duotone";
import SolarDangerTriangle from "~icons/solar/danger-triangle-bold-duotone";
import SolarDollarMinimalistic from "~icons/solar/dollar-minimalistic-bold-duotone";
import SolarDoubleAltArrowLeft from "~icons/solar/double-alt-arrow-left-linear";
import SolarDoubleAltArrowRight from "~icons/solar/double-alt-arrow-right-linear";
import SolarDownloadMinimalistic from "~icons/solar/download-minimalistic-bold-duotone";
import SolarDumbbell from "~icons/solar/dumbbell-bold-duotone";
import SolarForbiddenCircle from "~icons/solar/forbidden-circle-bold-duotone";
import SolarGlobal from "~icons/solar/global-bold-duotone";
import SolarIncognito from "~icons/solar/incognito-bold-duotone";
import SolarKey from "~icons/solar/key-bold-duotone";
import SolarList from "~icons/solar/list-bold-duotone";
import SolarLogout2 from "~icons/solar/logout-2-bold-duotone";
import SolarPenNewSquare from "~icons/solar/pen-new-square-bold-duotone";
import SolarPin from "~icons/solar/pin-bold-duotone";
import SolarPinOff from "~icons/solar/pin-off-bold-duotone";
import SolarPlain from "~icons/solar/plain-bold-duotone";
import SolarPlay from "~icons/solar/play-bold-duotone";
import SolarRefresh from "~icons/solar/refresh-linear";
import SolarSettings from "~icons/solar/settings-bold-duotone";
import SolarShieldCheck from "~icons/solar/shield-check-bold-duotone";
import SolarShieldKeyhole from "~icons/solar/shield-keyhole-bold-duotone";
import SolarShieldMinimalistic from "~icons/solar/shield-minimalistic-bold-duotone";
import SolarSledgehammer from "~icons/solar/sledgehammer-bold-duotone";
import SolarTrashBinTrash from "~icons/solar/trash-bin-trash-bold-duotone";
import SolarUndoLeftRound from "~icons/solar/undo-left-round-linear";
import SolarUserCheck from "~icons/solar/user-check-bold-duotone";
import SolarUserCheckRounded from "~icons/solar/user-check-rounded-bold-duotone";
import SolarUserMinusRounded from "~icons/solar/user-minus-rounded-bold-duotone";
import SolarUserPlusRounded from "~icons/solar/user-plus-rounded-bold-duotone";
import SolarUserRounded from "~icons/solar/user-rounded-bold-duotone";
import SolarUsersGroupRounded from "~icons/solar/users-group-rounded-bold-duotone";

export type AuditLogData = GetAuditLogResponse["data"];
export type AuditEntry = AuditLogData["entries"][number];
export type AuditLookup = AuditLogData["lookup"];
export type AuditAction = AuditEntry["action"];
export type AuditTargetType = NonNullable<AuditEntry["targetType"]>;
export type AuditEntity = NonNullable<AuditEntry["subjects"]>[number];
export type AuditEntityType = AuditEntity["type"];
export type AuditChange = NonNullable<AuditEntry["changes"]>[number];
export type AuditValue = AuditChange["before"];
export type AuditItem = NonNullable<AuditEntry["items"]>[number];
export type AuditRef = { ref: AuditEntityType; id: string };

export type AuditVariant = Exclude<Tone, "orange">;
export { TONE as VARIANT_TILE, TONE_TEXT as VARIANT_TEXT } from "#lib/components/ui/tones.js";

export const GHOST_NAME = "Ghost";

export type ResolvedUser = {
    id: string | null;
    discordId: string | null;
    name: string;
    image: string | null;
    role: Role | null;
    ghost: boolean;
};

export type ResolvedEntity = {
    type: AuditEntityType;
    id: string | null;
    name: string;
    detail: string | null;
    gone: boolean;
    user?: ResolvedUser;
    account?: AuditLookup["accounts"][number];
};

export type AuditResolver = ReturnType<typeof createResolver>;

export function createResolver(lookup: AuditLookup) {
    const usersById = new Map(lookup.users.map((u) => [u.id, u]));
    const usersByDiscord = new Map(lookup.users.flatMap((u) => (u.discordId ? [[u.discordId, u] as const] : [])));
    const accounts = new Map(lookup.accounts.map((a) => [a.tag, a]));
    const clans = new Map(lookup.clans.map((c) => [c.tag, c]));
    const cwlClans = new Map(lookup.cwlClans.map((c) => [c.tag, c]));
    const seasons = new Map(lookup.seasons.map((s) => [String(s.id), s]));
    const apiKeys = new Map(lookup.apiKeys.map((k) => [k.id, k]));
    const channels = new Map(lookup.channels.map((c) => [c.id, c]));

    function user(id: string | null | undefined, discordId?: string | null): ResolvedUser {
        const u = (id && usersById.get(id)) || (discordId && usersByDiscord.get(discordId)) || null;
        if (!u) return { id: id ?? null, discordId: discordId ?? null, name: GHOST_NAME, image: null, role: null, ghost: true };
        return { id: u.id, discordId: u.discordId, name: u.name, image: u.image, role: (u.role as Role | null) ?? null, ghost: false };
    }

    function entity(e: { type: AuditEntityType; id: string | null; discordId?: string | null }, fallbackName?: string | null): ResolvedEntity {
        const id = e.id;
        switch (e.type) {
            case "user": {
                const u = user(id, e.discordId);
                return { type: "user", id: u.id, name: u.name, detail: u.discordId, gone: u.ghost, user: u };
            }
            case "coc_account": {
                const a = id ? accounts.get(id) : undefined;
                const name = a?.name ?? fallbackName ?? id ?? "Unknown account";
                return {
                    type: "coc_account",
                    id,
                    name,
                    detail: [name !== id ? id : null, a?.townHall ? `TH ${a.townHall}` : null].filter(Boolean).join(" · ") || null,
                    gone: !a?.linked,
                    account: a,
                };
            }
            case "clan": {
                const c = id ? clans.get(id) : undefined;
                return { type: "clan", id, name: c?.name ?? c?.code ?? fallbackName ?? id ?? "Unknown clan", detail: id, gone: !c };
            }
            case "cwl_clan": {
                const c = id ? cwlClans.get(id) : undefined;
                return {
                    type: "cwl_clan",
                    id,
                    name: c?.name ?? fallbackName ?? id ?? "Unknown CWL clan",
                    detail: [id, c?.league].filter(Boolean).join(" · "),
                    gone: !c,
                };
            }
            case "cwl_season": {
                const s = id ? seasons.get(id) : undefined;
                return { type: "cwl_season", id, name: s?.name ?? fallbackName ?? `Season #${id}`, detail: `Season #${id}`, gone: !s };
            }
            case "api_key": {
                const k = id ? apiKeys.get(id) : undefined;
                return {
                    type: "api_key",
                    id,
                    name: k?.name ?? fallbackName ?? (k ? "Unnamed key" : "Deleted key"),
                    detail: k?.start ? `${k.start}…` : null,
                    gone: !k,
                };
            }
            case "discord_channel": {
                const ch = id ? channels.get(id) : undefined;
                return { type: "discord_channel", id, name: `#${ch?.name ?? id}`, detail: id, gone: !ch };
            }
        }
    }

    return { user, entity };
}

export function mergeLookups(a: AuditLookup, b: AuditLookup): AuditLookup {
    const by = <T>(xs: T[], ys: T[], key: (x: T) => string) => [...new Map([...xs, ...ys].map((x) => [key(x), x])).values()];
    return {
        users: by(a.users, b.users, (u) => u.id),
        accounts: by(a.accounts, b.accounts, (x) => x.tag),
        clans: by(a.clans, b.clans, (x) => x.tag),
        cwlClans: by(a.cwlClans, b.cwlClans, (x) => x.tag),
        seasons: by(a.seasons, b.seasons, (x) => String(x.id)),
        apiKeys: by(a.apiKeys, b.apiKeys, (x) => x.id),
        channels: by(a.channels, b.channels, (x) => x.id),
    };
}

export const EMPTY_LOOKUP: AuditLookup = { users: [], accounts: [], clans: [], cwlClans: [], seasons: [], apiKeys: [], channels: [] };

export type FieldKind = "text" | "number" | "onoff" | "yesno" | "role" | "date" | "status" | "accountType" | "id" | "list" | "hidden" | "tag";

export const FIELDS: Record<string, { label: string; kind?: FieldKind; suffix?: string }> = {
    status: { label: "Status", kind: "status" },
    linkedAccount: { label: "Linked account", kind: "tag" },
    applicantRole: { label: "Applicant role", kind: "role" },
    assignedTo: { label: "Assigned clan" },
    preferenceNum: { label: "Preference", kind: "number" },
    cocAccountClan: { label: "Playing from clan" },
    cocAccountTag: { label: "Account", kind: "tag" },
    awarded: { label: "Bonus awarded", kind: "yesno" },
    name: { label: "Name" },
    month: { label: "Month" },
    year: { label: "Year", kind: "number" },
    applicationsEnabled: { label: "Clan applications", kind: "onoff" },
    cwlEnabled: { label: "CWL signups", kind: "onoff" },
    siteMaintenanceMode: { label: "Maintenance mode", kind: "onoff" },
    guildId: { label: "Discord server", kind: "id" },
    currentCwlSeasonId: { label: "Current CWL season" },
    enabled: { label: "Enabled", kind: "onoff" },
    channelId: { label: "Ping channel" },
    intervalMinutes: { label: "Ping interval", kind: "number", suffix: " min" },
    pendingMembers: { label: "Not joined yet", kind: "number" },
    cocClanCode: { label: "Clan code" },
    cocClanName: { label: "Clan name" },
    cocClanTag: { label: "Clan tag", kind: "tag" },
    cocClanLevel: { label: "Clan level", kind: "number" },
    cocClanLeague: { label: "League" },
    cocClanLeader: { label: "Leader" },
    discordClanRoleId: { label: "Clan role", kind: "id" },
    discordClanChannelId: { label: "Clan channel", kind: "id" },
    discordStrikeChannelId: { label: "Strike log channel", kind: "id" },
    discordMemberRoleId: { label: "Member role", kind: "id" },
    discordElderRoleId: { label: "Elder role", kind: "id" },
    discordColeaderRoleId: { label: "Co-leader role", kind: "id" },
    discordLeaderRoleId: { label: "Leader role", kind: "id" },
    discordLeaderId: { label: "Leader (Discord)", kind: "id" },
    attacksRequirement: { label: "Attacks required", kind: "number" },
    donationsRequirement: { label: "Donations required", kind: "number" },
    clangamesRequirement: { label: "Clan games required", kind: "number" },
    strikes: { label: "Strikes", kind: "number" },
    points: { label: "Points", kind: "number" },
    reason: { label: "Reason" },
    kickAt: { label: "Kick limit", kind: "number" },
    reduceDays: { label: "Strike comes off on day", kind: "list" },
    resetMonths: { label: "Back to zero every", kind: "number", suffix: " months" },
    strikeRules: { label: "Rules", kind: "list" },
    warWeight: { label: "War weight", kind: "number" },
    isExternal: { label: "Account type", kind: "accountType" },
    currentClan: { label: "Current clan" },
    townHall: { label: "Town hall", kind: "number" },
    totalDonated: { label: "Donated", kind: "number" },
    totalReceived: { label: "Received", kind: "number" },
    clanGames: { label: "Clan games", kind: "number" },
    capitalGoldLooted: { label: "Capital looted", kind: "number" },
    capitalGoldContributed: { label: "Capital contributed", kind: "number" },
    activityScore: { label: "Activity score", kind: "number" },
    role: { label: "Role", kind: "role" },
    banned: { label: "Banned", kind: "yesno" },
    banReason: { label: "Ban reason" },
    banExpires: { label: "Ban expires", kind: "date" },
    apiAccess: { label: "API access", kind: "onoff" },
    scopes: { label: "Scopes", kind: "list" },
    expiresAt: { label: "Expires", kind: "date" },
    discordUsername: { label: "Discord username" },
    password: { label: "Password", kind: "hidden" },
    email: { label: "Email", kind: "hidden" },
    emailVerified: { label: "Email verified", kind: "hidden" },
    image: { label: "Avatar" },
    length: { label: "Characters", kind: "number" },
    lineCount: { label: "Lines", kind: "number" },
    createdAt: { label: "Created", kind: "date" },
};

const inline = (label: string) => (/^[A-Z]{2}/.test(label) ? label : label.charAt(0).toLowerCase() + label.slice(1));

export const fieldLabel = (field: string) => FIELDS[field]?.label ?? field.replace(/([A-Z])/g, " $1").replace(/^./, (c) => c.toUpperCase());

export const isRef = (v: AuditValue): v is AuditRef => !!v && typeof v === "object" && !Array.isArray(v) && "ref" in v;

const dateFmt = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" });

export function formatValue(field: string, v: AuditValue | undefined, r: AuditResolver): string {
    if (v === undefined || v === null || v === "") return "—";
    if (isRef(v)) return r.entity({ type: v.ref, id: v.id }).name;
    const meta = FIELDS[field];
    if (Array.isArray(v)) return v.length ? v.join(", ") : "—";
    switch (meta?.kind) {
        case "hidden":
            return "Hidden";
        case "onoff":
            return v ? "On" : "Off";
        case "yesno":
            return v ? "Yes" : "No";
        case "accountType":
            return v ? "External" : "Main";
        case "status":
        case "role":
            return String(v).charAt(0).toUpperCase() + String(v).slice(1);
        case "date":
            return dateFmt.format(new Date(String(v)));
        case "number":
            return `${typeof v === "number" ? v.toLocaleString() : v}${meta.suffix ?? ""}`;
    }
    return String(v);
}

export type Segment = string | { entity: AuditEntity; fallback?: string | null } | { field: string; value: AuditValue | undefined };

export const subject = (e: AuditEntry, relation: string) => e.subjects?.find((s) => s.relation === relation);
export const change = (e: AuditEntry, field: string) => e.changes?.find((c) => c.field === field);

function refEntity(v: AuditValue | undefined): AuditEntity | null {
    return isRef(v ?? null) ? { type: (v as AuditRef).ref, id: (v as AuditRef).id } : null;
}

const plural = (n: number, noun: string, pluralNoun = `${noun}s`) => `${n.toLocaleString()} ${n === 1 ? noun : pluralNoun}`;

const meta = (e: AuditEntry, key: string) => (e.metadata ?? {})[key];
const metaNum = (e: AuditEntry, key: string) => {
    const v = meta(e, key);
    return typeof v === "number" ? v : 0;
};
const itemCount = (e: AuditEntry) => metaNum(e, "itemsTotal") || e.items?.length || 0;

const snapshot = (e: AuditEntry, field: string) => {
    const c = change(e, field);
    const v = c?.before ?? c?.after;
    return typeof v === "string" ? v : null;
};

export function savedName(e: AuditEntry, s: NonNullable<AuditEntry["subjects"]>[number]): string | null {
    if (s.relation === "account") {
        const player = meta(e, "player");
        return typeof player === "string" ? player : snapshot(e, "cocAccountTag");
    }
    if (s.relation !== "target") return null;
    switch (s.type) {
        case "api_key":
        case "cwl_season":
            return snapshot(e, "name");
        case "clan":
        case "cwl_clan":
            return snapshot(e, "cocClanName") ?? snapshot(e, "cocClanCode");
        default:
            return null;
    }
}

function ent(e: AuditEntry, relation: string): Segment[] {
    const s = subject(e, relation);
    return s ? [{ entity: s, fallback: savedName(e, s) }] : [];
}

function userTarget(e: AuditEntry): Segment[] {
    return e.targetId ? [{ entity: subject(e, "target") ?? { type: "user", id: e.targetId } }] : ["a user"];
}

function applicationOf(e: AuditEntry, what: string): Segment[] {
    return [...ent(e, "applicant"), `'s ${what} for `, ...ent(e, "account")];
}

function fieldList(changes: AuditChange[] | null | undefined): string {
    const labels = (changes ?? []).map((c) => inline(fieldLabel(c.field)));
    if (labels.length <= 3) return labels.join(", ");
    return `${labels.slice(0, 3).join(", ")} and ${labels.length - 3} more`;
}

function changeSummary(e: AuditEntry, noun: Segment[]): Segment[] {
    const changes = e.changes ?? [];
    if (changes.length === 1) {
        const c = changes[0]!;
        return [
            `changed the ${inline(fieldLabel(c.field))} of `,
            ...noun,
            " from ",
            { field: c.field, value: c.before },
            " to ",
            { field: c.field, value: c.after },
        ];
    }
    return ["updated ", ...noun, changes.length ? ` (${fieldList(changes)})` : ""];
}

function toggleSummary(e: AuditEntry, fallback: string): Segment[] {
    const changes = e.changes ?? [];
    if (changes.length === 1) {
        const c = changes[0]!;
        const kind = FIELDS[c.field]?.kind;
        if (kind === "onoff") return [`turned ${c.after ? "on" : "off"} ${inline(fieldLabel(c.field))}`];
        return [`set ${inline(fieldLabel(c.field))} to `, { field: c.field, value: c.after }];
    }
    return changes.length ? [`updated ${fallback}: ${fieldList(changes)}`] : [`updated ${fallback}`];
}

function textEdit(e: AuditEntry, what: string): Segment[] {
    const added = metaNum(e, "linesAdded");
    const removed = metaNum(e, "linesRemoved");
    return [`updated the ${what}`, added || removed ? ` (+${added} −${removed} lines)` : ""];
}

export interface AuditActionConfig {
    label: string;
    icon: Component;
    variant: AuditVariant;
    describe: (e: AuditEntry) => Segment[];
}

export const AUDIT_ACTION_CONFIG: Record<AuditAction, AuditActionConfig> = {
    "clan_application.create": {
        label: "Clan application · submitted",
        icon: SolarPlain,
        variant: "blue",
        describe: (e) => ["applied to join with ", ...ent(e, "account")],
    },
    "clan_application.accepted": {
        label: "Clan application · accepted",
        icon: SolarCheck,
        variant: "green",
        describe: (e) => ["accepted ", ...applicationOf(e, "clan application")],
    },
    "clan_application.rejected": {
        label: "Clan application · rejected",
        icon: SolarClose,
        variant: "red",
        describe: (e) => ["rejected ", ...applicationOf(e, "clan application")],
    },
    "clan_application.pending": {
        label: "Clan application · pending",
        icon: SolarClockCircle,
        variant: "amber",
        describe: (e) => ["moved ", ...applicationOf(e, "clan application"), " back to pending"],
    },
    "clan_application.delete": {
        label: "Clan application · deleted",
        icon: SolarTrashBinTrash,
        variant: "red",
        describe: (e) => ["deleted ", ...applicationOf(e, "clan application")],
    },
    "clan_application.clear_accepted": {
        label: "Clan application · cleared accepted",
        icon: SolarTrashBinTrash,
        variant: "red",
        describe: (e) => [`cleared ${plural(metaNum(e, "deleted") || itemCount(e), "accepted clan application")}`],
    },
    "cwl_application.create": {
        label: "CWL application · submitted",
        icon: SolarPlain,
        variant: "blue",
        describe: (e) => [
            ...(e.subjects?.find((s) => s.relation === "applicant")?.id === e.actorId
                ? ["signed up "]
                : ["signed up ", ...ent(e, "applicant"), "'s "]),
            ...ent(e, "account"),
            " for CWL in ",
            ...ent(e, "season"),
        ],
    },
    "cwl_application.assign": {
        label: "CWL application · assigned",
        icon: SolarArrowRight,
        variant: "blue",
        describe: (e) => {
            const to = refEntity(change(e, "assignedTo")?.after);
            return ["assigned ", ...ent(e, "account"), " to ", ...(to ? [{ entity: to }] : ["a CWL clan"])];
        },
    },
    "cwl_application.unassign": {
        label: "CWL application · unassigned",
        icon: SolarUndoLeftRound,
        variant: "ghost",
        describe: (e) => {
            const from = refEntity(change(e, "assignedTo")?.before);
            return ["unassigned ", ...ent(e, "account"), ...(from ? [" from ", { entity: from }] : [])];
        },
    },
    "cwl_application.bulk_assign": {
        label: "CWL application · bulk assigned",
        icon: SolarDoubleAltArrowRight,
        variant: "blue",
        describe: (e) => [`assigned ${plural(itemCount(e), "account")} to `, ...ent(e, "assigned clan")],
    },
    "cwl_application.bulk_unassign": {
        label: "CWL application · bulk unassigned",
        icon: SolarDoubleAltArrowLeft,
        variant: "ghost",
        describe: (e) => [`unassigned ${plural(itemCount(e), "account")} from their CWL clans`],
    },
    "cwl_application.bulk_delete": {
        label: "CWL application · bulk deleted",
        icon: SolarTrashBinTrash,
        variant: "red",
        describe: (e) => [`deleted ${plural(metaNum(e, "count") || itemCount(e), "CWL application")}`],
    },
    "cwl_application.withdraw": {
        label: "CWL application · withdrawn",
        icon: SolarUndoLeftRound,
        variant: "ghost",
        describe: (e) => ["withdrew ", ...ent(e, "account"), " from CWL in ", ...ent(e, "season")],
    },
    "cwl_application.update_notes": {
        label: "CWL application · notes updated",
        icon: SolarPenNewSquare,
        variant: "amber",
        describe: () => ["updated CWL application notes"],
    },
    "cwl_bonus.tick": {
        label: "CWL bonus · awarded",
        icon: SolarCalendarCheck,
        variant: "green",
        describe: (e) => [
            "awarded ",
            ...ent(e, "member"),
            " a CWL bonus",
            ...(subject(e, "account") ? [" for ", ...ent(e, "account")] : []),
            " in ",
            ...ent(e, "season"),
        ],
    },
    "cwl_bonus.untick": {
        label: "CWL bonus · removed",
        icon: SolarCalendarMinimalistic,
        variant: "ghost",
        describe: (e) => ["removed ", ...ent(e, "member"), "'s CWL bonus in ", ...ent(e, "season")],
    },
    "cwl_season.create": {
        label: "CWL season · created",
        icon: SolarCalendarCheck,
        variant: "green",
        describe: (e) => ["created CWL season ", ...ent(e, "target")],
    },
    "cwl_season.rename": {
        label: "CWL season · renamed",
        icon: SolarPenNewSquare,
        variant: "amber",
        describe: (e) => [
            "renamed CWL season ",
            { field: "name", value: change(e, "name")?.before },
            " to ",
            { field: "name", value: change(e, "name")?.after },
        ],
    },
    "cwl_season.delete": {
        label: "CWL season · deleted",
        icon: SolarCalendarX,
        variant: "red",
        describe: (e) => ["deleted CWL season ", { field: "name", value: snapshot(e, "name") }],
    },
    "settings.update": {
        label: "Settings · updated",
        icon: SolarSettings,
        variant: "amber",
        describe: (e) => toggleSummary(e, "settings"),
    },
    "cwl_ping.settings_update": {
        label: "CWL ping · settings updated",
        icon: SolarBellBing,
        variant: "amber",
        describe: (e) => {
            const only = e.changes?.length === 1 ? e.changes[0] : null;
            if (only?.field === "enabled") return [`turned ${only.after ? "on" : "off"} the CWL ping`];
            return toggleSummary(e, "CWL ping settings");
        },
    },
    "cwl_ping.manual_run": {
        label: "CWL ping · manual run",
        icon: SolarPlay,
        variant: "blue",
        describe: (e) =>
            meta(e, "skippedReason")
                ? [`ran the CWL ping, which skipped: ${String(meta(e, "skippedReason"))}`]
                : [`ran the CWL ping, pinging ${plural(metaNum(e, "usersPinged"), "member")} across ${plural(metaNum(e, "clansPinged"), "clan")}`],
    },
    "rules.update": {
        label: "Rules · updated",
        icon: SolarSledgehammer,
        variant: "amber",
        describe: (e) => textEdit(e, "rules"),
    },
    "privacy.update": {
        label: "Privacy policy · updated",
        icon: SolarShieldKeyhole,
        variant: "amber",
        describe: (e) => textEdit(e, "privacy policy"),
    },
    "strike.post": {
        label: "Strikes · posted",
        icon: SolarDangerTriangle,
        variant: "red",
        describe: (e) => [`posted ${plural(metaNum(e, "count"), "strike")} in `, ...ent(e, "clan")],
    },
    "strike.notice": {
        label: "Strikes · reminder sent",
        icon: SolarBellBing,
        variant: "amber",
        describe: (e) => [`reminded ${plural(metaNum(e, "count"), "member")} in `, ...ent(e, "clan"), " about this season"],
    },
    "strike.remove": {
        label: "Strikes · removed",
        icon: SolarTrashBinTrash,
        variant: "green",
        describe: (e) => ["removed a strike from ", ...ent(e, "account"), " in ", ...ent(e, "clan")],
    },
    "strike.clear": {
        label: "Strikes · all cleared",
        icon: SolarTrashBinTrash,
        variant: "red",
        describe: (e) => [`cleared the strikes of ${plural(metaNum(e, "count"), "member")} in `, ...ent(e, "clan")],
    },
    "strike.skip": {
        label: "Strikes · suggestions skipped",
        icon: SolarClose,
        variant: "ghost",
        describe: (e) => [`skipped ${plural(metaNum(e, "count"), "suggested strike")} in `, ...ent(e, "clan")],
    },
    "strike.unskip": {
        label: "Strikes · suggestions brought back",
        icon: SolarUndoLeftRound,
        variant: "ghost",
        describe: (e) => [`brought back ${plural(metaNum(e, "count"), "suggested strike")} in `, ...ent(e, "clan")],
    },
    "strike.rules": {
        label: "Strikes · rules changed",
        icon: SolarSledgehammer,
        variant: "amber",
        describe: (e) => ["changed the strike rules of ", ...ent(e, "clan")],
    },
    "clan.create": {
        label: "Clan · created",
        icon: SolarAdd,
        variant: "green",
        describe: (e) => ["added family clan ", ...ent(e, "target")],
    },
    "clan.update": {
        label: "Clan · updated",
        icon: SolarPenNewSquare,
        variant: "amber",
        describe: (e) => changeSummary(e, ent(e, "target")),
    },
    "clan.delete": {
        label: "Clan · deleted",
        icon: SolarTrashBinTrash,
        variant: "red",
        describe: (e) => ["removed family clan ", ...ent(e, "target")],
    },
    "cwl_clan.create": {
        label: "CWL clan · created",
        icon: SolarAdd,
        variant: "green",
        describe: (e) => ["added CWL clan ", ...ent(e, "target")],
    },
    "cwl_clan.update": {
        label: "CWL clan · updated",
        icon: SolarPenNewSquare,
        variant: "amber",
        describe: (e) => changeSummary(e, ent(e, "target")),
    },
    "cwl_clan.delete": {
        label: "CWL clan · deleted",
        icon: SolarTrashBinTrash,
        variant: "red",
        describe: (e) => ["removed CWL clan ", ...ent(e, "target")],
    },
    "cwl_clan.sync_leagues": {
        label: "CWL clan · leagues synced",
        icon: SolarRefresh,
        variant: "blue",
        describe: (e) => [
            `synced CWL clans from the game, ${plural(metaNum(e, "updated"), "clan")} changed`,
            metaNum(e, "failed") ? `, ${metaNum(e, "failed")} failed` : "",
        ],
    },
    "coc_account.create": {
        label: "COC account · added",
        icon: SolarUserPlusRounded,
        variant: "green",
        describe: (e) =>
            subject(e, "owner")?.id === e.actorId
                ? ["linked their account ", ...ent(e, "target")]
                : ["linked ", ...ent(e, "target"), " to ", ...ent(e, "owner")],
    },
    "coc_account.import": {
        label: "COC account · imported",
        icon: SolarDownloadMinimalistic,
        variant: "blue",
        describe: (e) => [`imported ${plural(metaNum(e, "count") || itemCount(e), "account")}`],
    },
    "coc_account.stats_update": {
        label: "COC account · stats edited",
        icon: SolarPenNewSquare,
        variant: "amber",
        describe: (e) => changeSummary(e, ent(e, "target")),
    },
    "coc_account.weight_update": {
        label: "COC account · war weight",
        icon: SolarDumbbell,
        variant: "amber",
        describe: (e) => changeSummary(e, ent(e, "target")),
    },
    "coc_account.mark_external": {
        label: "COC account · marked external",
        icon: SolarGlobal,
        variant: "amber",
        describe: (e) => ["marked ", ...ent(e, "target"), " as external"],
    },
    "coc_account.mark_main": {
        label: "COC account · marked main",
        icon: SolarShieldCheck,
        variant: "green",
        describe: (e) => ["marked ", ...ent(e, "target"), " as main"],
    },
    "coc_account.sync": {
        label: "COC account · synced",
        icon: SolarRefresh,
        variant: "blue",
        describe: (e) => [
            `synced stats from a Google Sheet, ${plural(metaNum(e, "changed"), "account")} changed of ${metaNum(e, "updated").toLocaleString()} matched`,
        ],
    },
    "coc_account.sync_war_weights": {
        label: "COC account · war weights synced",
        icon: SolarRefresh,
        variant: "blue",
        describe: (e) => [`synced war weights from FWA, ${plural(metaNum(e, "changed"), "weight")} changed`],
    },
    "coc_account.delete": {
        label: "COC account · deleted",
        icon: SolarTrashBinTrash,
        variant: "red",
        describe: (e) => ["deleted ", ...ent(e, "target"), ...(subject(e, "owner") ? [" owned by ", ...ent(e, "owner")] : [])],
    },
    "coc_account.bulk_delete": {
        label: "COC account · bulk deleted",
        icon: SolarTrashBinTrash,
        variant: "red",
        describe: (e) => [`deleted ${plural(metaNum(e, "count") || itemCount(e), "account")}`],
    },
    "user.role_set": {
        label: "User · role set",
        icon: SolarShieldMinimalistic,
        variant: "amber",
        describe: (e) => {
            const c = change(e, "role");
            return c
                ? ["changed ", ...userTarget(e), "'s role from ", { field: "role", value: c.before }, " to ", { field: "role", value: c.after }]
                : ["changed the role of ", ...userTarget(e)];
        },
    },
    "user.create": {
        label: "User · created",
        icon: SolarUserPlusRounded,
        variant: "green",
        describe: (e) => ["created ", ...userTarget(e)],
    },
    "user.update": {
        label: "User · updated",
        icon: SolarPenNewSquare,
        variant: "amber",
        describe: (e) => ["updated ", ...userTarget(e), e.changes?.length ? ` (${fieldList(e.changes)})` : ""],
    },
    "user.ban": {
        label: "User · banned",
        icon: SolarForbiddenCircle,
        variant: "red",
        describe: (e) => {
            const reason = change(e, "banReason")?.after;
            return ["banned ", ...userTarget(e), typeof reason === "string" && reason ? `: ${reason}` : ""];
        },
    },
    "user.unban": {
        label: "User · unbanned",
        icon: SolarUserCheckRounded,
        variant: "green",
        describe: (e) => ["unbanned ", ...userTarget(e)],
    },
    "user.remove": {
        label: "User · removed",
        icon: SolarUserMinusRounded,
        variant: "red",
        describe: (e) => ["removed ", ...userTarget(e)],
    },
    "user.password_set": {
        label: "User · password set",
        icon: SolarKey,
        variant: "amber",
        describe: (e) => ["set the password for ", ...userTarget(e)],
    },
    "user.session_revoked": {
        label: "User · session revoked",
        icon: SolarLogout2,
        variant: "red",
        describe: (e) => ["signed ", ...userTarget(e), " out of one session"],
    },
    "user.sessions_revoked": {
        label: "User · all sessions revoked",
        icon: SolarLogout2,
        variant: "red",
        describe: (e) => [
            "signed ",
            ...userTarget(e),
            " out everywhere",
            metaNum(e, "sessionsRevoked") ? ` (${plural(metaNum(e, "sessionsRevoked"), "session")})` : "",
        ],
    },
    "user.impersonate": {
        label: "User · impersonation started",
        icon: SolarIncognito,
        variant: "purple",
        describe: (e) => ["started impersonating ", ...userTarget(e)],
    },
    "user.impersonate_stop": {
        label: "User · impersonation stopped",
        icon: SolarUserCheck,
        variant: "ghost",
        describe: (e) => ["stopped impersonating ", ...userTarget(e)],
    },
    "user.api_access_granted": {
        label: "User · API access granted",
        icon: SolarKey,
        variant: "green",
        describe: (e) => ["granted API access to ", ...userTarget(e)],
    },
    "user.api_access_revoked": {
        label: "User · API access revoked",
        icon: SolarShieldKeyhole,
        variant: "red",
        describe: (e) => [
            "revoked API access from ",
            ...userTarget(e),
            metaNum(e, "disabledKeys") ? `, disabling ${plural(metaNum(e, "disabledKeys"), "key")}` : "",
        ],
    },
    "user.usernames_refreshed": {
        label: "User · Discord usernames refreshed",
        icon: SolarRefresh,
        variant: "blue",
        describe: (e) => [`refreshed Discord usernames, ${plural(metaNum(e, "updated"), "user")} changed`],
    },
    "community.pin": { label: "Community · pinned", icon: SolarPin, variant: "amber", describe: (e) => [`pinned community post #${e.targetId}`] },
    "community.unpin": {
        label: "Community · unpinned",
        icon: SolarPinOff,
        variant: "ghost",
        describe: (e) => [`unpinned community post #${e.targetId}`],
    },
    "community.comment.hide": {
        label: "Community · comment hidden",
        icon: SolarForbiddenCircle,
        variant: "red",
        describe: (e) => [`hid community comment #${e.targetId}`],
    },
    "community.comment.restore": {
        label: "Community · comment restored",
        icon: SolarUndoLeftRound,
        variant: "green",
        describe: (e) => [`restored community comment #${e.targetId}`],
    },
    "community.comment.resolve": {
        label: "Community · comment reports resolved",
        icon: SolarCheck,
        variant: "blue",
        describe: (e) => [`resolved reports for community comment #${e.targetId}`],
    },
    "community.hide": {
        label: "Community · hidden",
        icon: SolarForbiddenCircle,
        variant: "red",
        describe: (e) => [`hid community post #${e.targetId}`],
    },
    "community.restore": {
        label: "Community · restored",
        icon: SolarUndoLeftRound,
        variant: "green",
        describe: (e) => [`restored community post #${e.targetId}`],
    },
    "community.resolve": {
        label: "Community · reports resolved",
        icon: SolarCheck,
        variant: "blue",
        describe: (e) => [`resolved reports for community post #${e.targetId}`],
    },
    "api_key.create": {
        label: "API key · created",
        icon: SolarAdd,
        variant: "green",
        describe: (e) => ["created the API key ", ...ent(e, "target")],
    },
    "api_key.update": {
        label: "API key · updated",
        icon: SolarPenNewSquare,
        variant: "amber",
        describe: (e) => changeSummary(e, ["the API key ", ...ent(e, "target")]),
    },
    "api_key.delete": {
        label: "API key · revoked",
        icon: SolarTrashBinTrash,
        variant: "red",
        describe: (e) => ["revoked the API key ", ...ent(e, "target")],
    },
};

const FALLBACK_CONFIG: AuditActionConfig = {
    label: "Unknown action",
    icon: SolarSettings,
    variant: "ghost",
    describe: (e) => [`${e.action}${e.targetType ? ` on ${e.targetType}` : ""}${e.targetId ? ` #${e.targetId}` : ""}`],
};

export function actionConfig(action: string): AuditActionConfig {
    return AUDIT_ACTION_CONFIG[action as AuditAction] ?? FALLBACK_CONFIG;
}

// Rows written before the audit revamp carry only free-form metadata.
const LEGACY_KEYS = [
    "cocAccountTag",
    "cocClanTag",
    "cocClanCode",
    "cocClanName",
    "name",
    "targetName",
    "assignedClanTag",
    "count",
    "deleted",
    "updated",
];

function isLegacy(e: AuditEntry) {
    return !e.subjects && !e.changes && !e.items && !e.context;
}

export function describe(e: AuditEntry): Segment[] {
    const cfg = actionConfig(e.action);
    if (!isLegacy(e)) return cfg.describe(e);
    const m = e.metadata ?? {};
    const details = LEGACY_KEYS.flatMap((k) => (typeof m[k] === "string" || typeof m[k] === "number" ? [String(m[k])] : []));
    const what = cfg.label.split(" · ").reverse().join(" ").toLowerCase();
    return [`${what}${details.length ? `: ${details.join(", ")}` : ""}`];
}

export function toText(segments: Segment[], r: AuditResolver): string {
    return segments
        .map((s) => {
            if (typeof s === "string") return s;
            if ("entity" in s) return r.entity(s.entity, s.fallback).name;
            return formatValue(s.field, s.value, r);
        })
        .join("");
}

export function describeText(e: AuditEntry, r: AuditResolver): string {
    return toText(describe(e), r);
}

export function actorOf(e: AuditEntry, r: AuditResolver): ResolvedUser | null {
    return e.actorId ? r.user(e.actorId) : null;
}

export const AUDIT_TARGET_LABELS: Record<AuditTargetType, string> = {
    clan_application: "Clan applications",
    cwl_application: "CWL applications",
    cwl_bonus: "CWL bonus",
    cwl_season: "CWL seasons",
    strike: "Strikes",
    settings: "Settings",
    rules: "Rules",
    privacy: "Privacy",
    clan: "Clans",
    cwl_clan: "CWL clans",
    coc_account: "COC accounts",
    user: "Users",
    api_key: "API keys",
    community_post: "Community posts",
    community_comment: "Community comments",
};

export const AUDIT_TARGET_ICONS: Record<AuditTargetType, Component> = {
    clan_application: SolarUserPlusRounded,
    cwl_application: SolarCupStar,
    cwl_bonus: SolarDollarMinimalistic,
    cwl_season: SolarCalendarCheck,
    strike: SolarDangerTriangle,
    settings: SolarSettings,
    rules: SolarSledgehammer,
    privacy: SolarShieldKeyhole,
    clan: SolarShieldMinimalistic,
    cwl_clan: SolarCupStar,
    coc_account: SolarUserRounded,
    user: SolarUsersGroupRounded,
    api_key: SolarKey,
    community_post: SolarSledgehammer,
    community_comment: SolarSledgehammer,
};

export const auditActionOptions: Option[] = [
    { label: "All actions", value: "", icon: SolarList },
    ...(Object.entries(AUDIT_ACTION_CONFIG) as [AuditAction, AuditActionConfig][]).map(([value, cfg]) => ({
        label: cfg.label,
        value,
        icon: cfg.icon,
    })),
];

export const auditTargetOptions: Option[] = [
    { label: "All targets", value: "", icon: SolarList },
    ...(Object.entries(AUDIT_TARGET_LABELS) as [AuditTargetType, string][]).map(([value, label]) => ({
        label,
        value,
        icon: AUDIT_TARGET_ICONS[value],
    })),
];

export const auditSourceOptions: Option[] = [
    { label: "All sources", value: "", icon: SolarList },
    { label: "Web", value: "web", icon: SolarGlobal },
    { label: "API", value: "api", icon: SolarKey },
];

export const auditRangeOptions: Option[] = [
    { label: "Any time", value: "", icon: SolarClockCircle },
    { label: "Last 24 hours", value: "1", icon: SolarClockCircle },
    { label: "Last 7 days", value: "7", icon: SolarClockCircle },
];
