import { ROLE_DETAILS } from "#lib/components/ui/RoleBadge.svelte";
import type { Tone } from "#lib/components/ui/tones.js";
import { maxPermLevel, statement, type JpaPermission } from "@repo/auth-shared";
import type { Component } from "svelte";
import SolarGlobal from "~icons/solar/global-bold-duotone";

/** `writes` drives the create form's warning, so it has to track what the routes at that level really do. */
export const SCOPE_LABELS: Record<JpaPermission, { label: string; variant: Tone; icon: Component; description: string; writes: boolean }> = {
    apply: {
        label: "Public",
        variant: "ghost",
        icon: SolarGlobal,
        description: "Clan, player, war and CWL lookups, plus the rules page.",
        writes: false,
    },
    cwl: {
        ...ROLE_DETAILS.verified,
        description: "Community posts, screenshots, likes, comments and reports. Manage your own posts and comments.",
        writes: true,
    },
    review: {
        ...ROLE_DETAILS.reviewer,
        description: "Community moderation and pinning, join application decisions and site analytics.",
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

export const SELECTABLE_SCOPES = statement.jpa;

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
    "2xx": "var(--color-emerald-500)",
    "3xx": "var(--color-sky-500)",
    "4xx": "var(--color-amber-500)",
    "429": "var(--color-orange-500)",
    "5xx": "var(--color-red-500)",
};
