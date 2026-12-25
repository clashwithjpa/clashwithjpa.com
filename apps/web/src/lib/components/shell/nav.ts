import type { Permissions } from "#lib/guard.js";
import type { JpaPermission } from "@repo/auth-shared";
import type { Component } from "svelte";
import AppsActive from "~icons/solar/bill-list-bold-duotone";
import Apps from "~icons/solar/bill-list-linear";
import RulesActive from "~icons/solar/book-2-bold-duotone";
import Rules from "~icons/solar/book-2-linear";
import CwlActive from "~icons/solar/cup-star-bold-duotone";
import Cwl from "~icons/solar/cup-star-linear";
import StrikesActive from "~icons/solar/danger-triangle-bold-duotone";
import Strikes from "~icons/solar/danger-triangle-linear";
import ApplyActive from "~icons/solar/document-add-bold-duotone";
import Apply from "~icons/solar/document-add-linear";
import FlagActive from "~icons/solar/flag-bold-duotone";
import Flag from "~icons/solar/flag-linear";
import AccountsActive from "~icons/solar/gamepad-bold-duotone";
import Accounts from "~icons/solar/gamepad-linear";
import HistoryActive from "~icons/solar/history-bold-duotone";
import History from "~icons/solar/history-linear";
import HomeActive from "~icons/solar/home-smile-bold-duotone";
import Home from "~icons/solar/home-smile-linear";
import KeyActive from "~icons/solar/key-bold-duotone";
import Key from "~icons/solar/key-linear";
import BonusActive from "~icons/solar/medal-ribbons-star-bold-duotone";
import Bonus from "~icons/solar/medal-ribbons-star-linear";
import SettingsActive from "~icons/solar/settings-bold-duotone";
import Settings from "~icons/solar/settings-linear";
import ShieldActive from "~icons/solar/shield-bold-duotone";
import PrivacyActive from "~icons/solar/shield-keyhole-bold-duotone";
import Privacy from "~icons/solar/shield-keyhole-linear";
import Shield from "~icons/solar/shield-linear";
import UserActive from "~icons/solar/user-rounded-bold-duotone";
import User from "~icons/solar/user-rounded-linear";
import CommunityActive from "~icons/solar/users-group-two-rounded-bold-duotone";
import Community from "~icons/solar/users-group-two-rounded-linear";

export type FeatureFlag = "applicationsEnabled" | "cwlEnabled";
export type Features = Record<FeatureFlag, boolean>;

export interface NavigationLink {
    name: string;
    short?: string;
    href: string;
    icon: Component;
    activeIcon: Component;
    category: string;
    description?: string;
    requiredPerm?: JpaPermission;
    requiredFeature?: FeatureFlag;
}

const DASHBOARD: NavigationLink[] = [
    { name: "Home", icon: Home, activeIcon: HomeActive, href: "/dashboard", category: "General" },
    {
        name: "Apply",
        icon: Apply,
        activeIcon: ApplyActive,
        href: "/dashboard/apply",
        category: "General",
        requiredPerm: "apply",
        requiredFeature: "applicationsEnabled",
    },
    {
        name: "CWL",
        icon: Cwl,
        activeIcon: CwlActive,
        href: "/dashboard/cwl",
        category: "General",
        requiredPerm: "cwl",
        requiredFeature: "cwlEnabled",
    },
    { name: "Community", icon: Community, activeIcon: CommunityActive, href: "/dashboard/community", category: "General", requiredPerm: "cwl" },
    { name: "API Keys", icon: Key, activeIcon: KeyActive, href: "/dashboard/api-keys", category: "Account", requiredPerm: "cwl" },
    { name: "Settings", icon: Settings, activeIcon: SettingsActive, href: "/dashboard/settings", category: "Account" },
];

const ADMIN: NavigationLink[] = [
    { name: "Home", icon: Home, activeIcon: HomeActive, href: "/admin", category: "Overview", requiredPerm: "review" },
    {
        name: "CWL",
        icon: Cwl,
        activeIcon: CwlActive,
        href: "/admin/cwl-applications",
        category: "CWL",
        description: "Manage CWL applications and assignments",
        requiredPerm: "manage",
    },
    {
        name: "CWL Clans",
        icon: Shield,
        activeIcon: ShieldActive,
        href: "/admin/cwl-clans",
        category: "CWL",
        description: "Add or remove clans for CWL assignments",
        requiredPerm: "sudo",
    },
    {
        name: "Bonus",
        icon: Bonus,
        activeIcon: BonusActive,
        href: "/admin/bonus",
        category: "CWL",
        description: "Assign CWL bonuses and review account stats",
        requiredPerm: "manage",
    },
    {
        name: "Applications",
        short: "Joins",
        icon: Apps,
        activeIcon: AppsActive,
        href: "/admin/join-applications",
        category: "Members",
        description: "Review pending clan join applications",
        requiredPerm: "review",
    },
    {
        name: "Community",
        icon: Community,
        activeIcon: CommunityActive,
        href: "/admin/community",
        category: "Members",
        description: "Review reported and hidden posts and comments",
        requiredPerm: "review",
    },
    {
        name: "Strikes",
        icon: Strikes,
        activeIcon: StrikesActive,
        href: "/admin/strikes",
        category: "Members",
        description: "Give strikes and remind members who are behind",
        requiredPerm: "manage",
    },
    {
        name: "Users",
        icon: User,
        activeIcon: UserActive,
        href: "/admin/users",
        category: "Members",
        description: "Manage users, roles and sessions",
        requiredPerm: "manage",
    },
    {
        name: "COC Accounts",
        short: "Accounts",
        icon: Accounts,
        activeIcon: AccountsActive,
        href: "/admin/coc-accounts",
        category: "Members",
        description: "View linked accounts and edit war weights",
        requiredPerm: "manage",
    },
    {
        name: "Clans",
        icon: Flag,
        activeIcon: FlagActive,
        href: "/admin/clans",
        category: "Members",
        description: "Manage JPA clans, Discord links and requirements",
        requiredPerm: "sudo",
    },
    {
        name: "Rules",
        icon: Rules,
        activeIcon: RulesActive,
        href: "/admin/rules",
        category: "System",
        description: "Edit alliance rules",
        requiredPerm: "manage",
    },
    {
        name: "Privacy",
        icon: Privacy,
        activeIcon: PrivacyActive,
        href: "/admin/privacy",
        category: "System",
        description: "Edit the site privacy policy",
        requiredPerm: "root",
    },
    {
        name: "Audit Log",
        icon: History,
        activeIcon: HistoryActive,
        href: "/admin/audit-log",
        category: "System",
        description: "View server actions history",
        requiredPerm: "manage",
    },
    {
        name: "Settings",
        icon: Settings,
        activeIcon: SettingsActive,
        href: "/admin/settings",
        category: "System",
        description: "Site-wide toggles and configuration",
        requiredPerm: "sudo",
    },
];

export function navigationFor(permissions: Permissions, features: Features, apiAccess: boolean) {
    const allowed = (link: NavigationLink) =>
        (!link.requiredPerm || permissions[link.requiredPerm]) &&
        (!link.requiredFeature || features[link.requiredFeature]) &&
        (link.href !== "/dashboard/api-keys" || apiAccess);
    return { dashboardLinks: DASHBOARD.filter(allowed), adminLinks: ADMIN.filter(allowed) };
}

export const groupLinks = (links: NavigationLink[]) => [...Map.groupBy(links, (link) => link.category)].map(([name, items]) => ({ name, items }));
