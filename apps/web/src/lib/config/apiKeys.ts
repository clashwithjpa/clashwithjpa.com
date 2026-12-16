import type Badge from "#lib/components/ui/Badge.svelte";
import { ROLE_DETAILS } from "#lib/components/ui/RoleBadge.svelte";
import { maxPermLevel, statement, type JpaPermission } from "@repo/auth-shared";
import type { Component, ComponentProps } from "svelte";
import TablerWorld from "~icons/tabler/world";

/** `writes` drives the create form's warning, so it has to track what the routes at that level really do. */
export const SCOPE_LABELS: Record<
    JpaPermission,
    { label: string; variant: ComponentProps<typeof Badge>["variant"]; icon: Component; description: string; writes: boolean }
> = {
    apply: {
        label: "Public",
        variant: "ghost",
        icon: TablerWorld,
        description: "Clan, player, war and CWL lookups, plus the rules page.",
        writes: false,
    },
    cwl: {
        ...ROLE_DETAILS.verified,
        description: "Clan, player, war and CWL lookups, plus the rules page.",
        writes: false,
    },
    review: {
        ...ROLE_DETAILS.reviewer,
        description: "Join applications, including accepting and rejecting them, and the site analytics.",
        writes: true,
    },
    manage: {
        ...ROLE_DETAILS.manager,
        description: "CWL rosters, bonuses and war weights, the member list, the audit log and the rules page.",
        writes: true,
    },
    sudo: {
        ...ROLE_DETAILS.admin,
        description: "Creating and deleting clans, seasons and CoC accounts, plus site settings.",
        writes: true,
    },
    root: {
        ...ROLE_DETAILS.superadmin,
        description: "Everything your own account can do, with no restrictions.",
        writes: true,
    },
};

/** `cwl` is left out: every route it opens is denied to API keys, so it would be the same as `apply`. Existing keys can still hold it. */
export const SELECTABLE_SCOPES = statement.jpa.filter((perm) => perm !== "cwl") as JpaPermission[];

export type ApiKeyRow = {
    id: string;
    name: string | null;
    start: string | null;
    prefix: string | null;
    enabled: boolean;
    requestCount: number;
    remaining: number | null;
    rateLimitMax: number | null;
    rateLimitTimeWindow: number | null;
    lastRequest: Date | string | null;
    expiresAt: Date | string | null;
    createdAt: Date | string;
    permissions?: Record<string, string[]> | null;
};

export function keyScopes(apiKey: ApiKeyRow): JpaPermission[] {
    return (apiKey.permissions?.jpa ?? []) as JpaPermission[];
}

export function keyLevel(apiKey: ApiKeyRow): JpaPermission | null {
    const level = maxPermLevel(keyScopes(apiKey));
    return level < 0 ? null : (statement.jpa[level] as JpaPermission);
}

export function scopesUpTo(level: JpaPermission): JpaPermission[] {
    return statement.jpa.slice(0, statement.jpa.indexOf(level) + 1) as JpaPermission[];
}

export function maskedKey(apiKey: ApiKeyRow): string {
    if (apiKey.start) return `${apiKey.start}${"•".repeat(8)}`;
    return `${apiKey.prefix ?? "jpa_"}${"•".repeat(8)}`;
}

export const STATUS_CLASS_COLORS: Record<string, string> = {
    "2xx": "#22c55e",
    "3xx": "#3b82f6",
    "4xx": "#eab308",
    "429": "#f97316",
    "5xx": "#ef4444",
};
