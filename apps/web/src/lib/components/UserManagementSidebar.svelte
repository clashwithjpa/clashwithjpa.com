<script lang="ts" module>
    type Tab = "overview" | "accounts" | "sessions";

    let pickedTab = $state<Tab>("overview");
</script>

<script lang="ts">
    import { authClient } from "#lib/auth.js";
    import ClanBadge from "#lib/components/ClanBadge.svelte";
    import CopyTag from "#lib/components/grid/CopyTag.svelte";
    import Badge from "#lib/components/ui/Badge.svelte";
    import Button from "#lib/components/ui/Button.svelte";
    import ConfirmationDialog from "#lib/components/ui/ConfirmationDialog.svelte";
    import Icon from "#lib/components/ui/Icon.svelte";
    import { roleOptions } from "#lib/components/ui/RoleBadge.svelte";
    import Select from "#lib/components/ui/Select.svelte";
    import Spinner from "#lib/components/ui/Spinner.svelte";
    import Tabs from "#lib/components/ui/Tabs.svelte";
    import Toggle from "#lib/components/ui/Toggle.svelte";
    import { TONE_TEXT } from "#lib/components/ui/tones.js";
    import TownHall from "#lib/components/ui/TownHall.svelte";
    import { ROLE_LEVELS, roleLevel } from "#lib/config/roles.js";
    import { toast } from "#lib/toast.js";
    import { cn, errorMessage, formatDate, formatDateTime, formatRelativeTime } from "#lib/utils.js";
    import { CLAN_ROLES, noClanText, strikesText } from "#lib/utils/game.js";
    import { details } from "#lib/utils/names.js";
    import { goto } from "$app/navigation";
    import {
        deleteCocAccount,
        getUserOverview,
        setUserApiAccess,
        updateCocAccountExternal,
        type GetUserOverviewResponse,
    } from "@repo/clashofclans-client";
    import { untrack, type Component } from "svelte";
    import { flip } from "svelte/animate";
    import { cubicOut } from "svelte/easing";
    import { prefersReducedMotion } from "svelte/motion";
    import SimpleIconsDiscord from "~icons/simple-icons/discord";
    import SolarCalendar from "~icons/solar/calendar-bold-duotone";
    import SolarCheckCircle from "~icons/solar/check-circle-bold-duotone";
    import SolarClockCircle from "~icons/solar/clock-circle-bold-duotone";
    import SolarDocumentText from "~icons/solar/document-text-bold-duotone";
    import SolarForbiddenCircle from "~icons/solar/forbidden-circle-bold-duotone";
    import SolarGamepad from "~icons/solar/gamepad-bold-duotone";
    import SolarGlobal from "~icons/solar/global-bold-duotone";
    import SolarHistory from "~icons/solar/history-bold-duotone";
    import SolarIncognito from "~icons/solar/incognito-bold-duotone";
    import SolarKey from "~icons/solar/key-bold-duotone";
    import SolarMonitorSmartphone from "~icons/solar/monitor-smartphone-bold-duotone";
    import SolarRefresh from "~icons/solar/refresh-linear";
    import SolarShieldCheck from "~icons/solar/shield-check-bold-duotone";
    import SolarSquareArrowRightUp from "~icons/solar/square-arrow-right-up-linear";
    import SolarTransferVertical from "~icons/solar/transfer-vertical-bold-duotone";
    import SolarTrashBinTrash from "~icons/solar/trash-bin-trash-bold-duotone";
    import SolarUserId from "~icons/solar/user-id-bold-duotone";
    import SolarWidget2 from "~icons/solar/widget-2-bold-duotone";
    import SessionList from "./SessionList.svelte";
    import type { ManagedUser } from "./UserPanel.svelte";

    interface Props {
        user: ManagedUser;
        pickedRole?: string;
        onBanToggle: () => void;
        onRemove: () => void;
        onRoleChange: (role: string) => void;
        onApiAccessChange: () => void;
        onAccountChanged?: (id: number, isExternal: boolean | null) => void;
        onAccounts?: (userId: string, accounts: LinkedAccount[]) => void;
        isCurrentUser?: boolean;
        isProcessing?: boolean;
    }

    let {
        user,
        pickedRole,
        onBanToggle,
        onRemove,
        onRoleChange,
        onApiAccessChange,
        onAccountChanged,
        onAccounts,
        isCurrentUser = false,
        isProcessing = false,
    }: Props = $props();

    const currentSession = authClient.useSession();
    let canManageSessions = $derived(
        ($currentSession.data?.user?.role ?? "")
            .split(",")
            .map((r) => r.trim())
            .includes("superadmin"),
    );
    let canActOnTarget = $derived(roleLevel(user.role) < roleLevel($currentSession.data?.user?.role));
    let canImpersonateRole = $derived(roleLevel($currentSession.data?.user?.role) >= ROLE_LEVELS.superadmin);
    let canImpersonate = $derived(canImpersonateRole && canActOnTarget);
    let canRemoveRole = $derived(roleLevel($currentSession.data?.user?.role) >= ROLE_LEVELS.admin);
    let canDeleteAccount = $derived(roleLevel($currentSession.data?.user?.role) >= ROLE_LEVELS.admin);
    let canToggleExternal = $derived(roleLevel($currentSession.data?.user?.role) >= ROLE_LEVELS.manager);
    let impersonating = $state(false);
    let togglingExternalId = $state<number | null>(null);

    let lastActiveAt = $derived(user.lastActiveAt);
    let assignableRoles = $derived(roleOptions.filter((option) => roleLevel(option.value) < roleLevel($currentSession.data?.user?.role)));

    let canViewApiAccess = $derived(roleLevel($currentSession.data?.user?.role) >= ROLE_LEVELS.admin);
    let canGrantApiAccess = $derived(roleLevel($currentSession.data?.user?.role) >= ROLE_LEVELS.superadmin);
    let targetCanUseApiKeys = $derived(roleLevel(user.role) >= ROLE_LEVELS.verified);
    let apiAccess = $derived(!!user.apiAccess);
    let togglingApiAccess = $state(false);

    async function toggleApiAccess(next: boolean) {
        togglingApiAccess = true;
        const previous = apiAccess;
        apiAccess = next;
        try {
            const resp = await setUserApiAccess({ path: { userid: user.id }, body: { enabled: next } });
            if (resp.data) {
                toast.success(
                    next
                        ? `API access enabled for ${user.name}`
                        : `API access revoked for ${user.name}${resp.data.data.disabledKeys ? `, ${resp.data.data.disabledKeys} key${resp.data.data.disabledKeys === 1 ? "" : "s"} disabled` : ""}`,
                );
                onApiAccessChange();
            } else {
                apiAccess = previous;
                toast.error(`Couldn't change API access for ${user.name}`, { description: errorMessage(resp.error) });
            }
        } catch (err) {
            console.error("Toggle API access error:", err);
            apiAccess = previous;
            toast.error(`Couldn't change API access for ${user.name}`, { description: errorMessage(err) });
        } finally {
            togglingApiAccess = false;
        }
    }

    async function handleImpersonate() {
        impersonating = true;
        const { error } = await authClient.admin.impersonateUser({ userId: user.id });
        if (error) {
            toast.error(`Couldn't impersonate ${user.name}`, { description: error.message });
            impersonating = false;
        } else {
            await $currentSession.refetch?.();
            toast.success(`Now impersonating ${user.name}`);
            await goto("/dashboard", { refreshAll: true });
        }
    }

    let tabs = $derived<{ key: Tab; label: string; icon: Component }[]>([
        { key: "overview", label: "Overview", icon: SolarWidget2 },
        { key: "accounts", label: "Accounts", icon: SolarGamepad },
        ...(canManageSessions ? [{ key: "sessions" as const, label: "Sessions", icon: SolarMonitorSmartphone }] : []),
    ]);
    const activeTab = $derived(tabs.some((tab) => tab.key === pickedTab) ? pickedTab : "overview");

    type Overview = GetUserOverviewResponse["data"];
    type LinkedAccount = Overview["accounts"][number];

    let overview = $state.raw<Overview | null>(null);
    let overviewFailed = $state(false);
    const userId = $derived(user.id);

    async function loadOverview(id: string) {
        overview = null;
        overviewFailed = false;
        const { data } = await getUserOverview({ path: { userid: id } }).catch(() => ({ data: undefined }));
        if (data) onAccounts?.(id, data.data.accounts);
        if (id !== userId) return;
        overview = data?.data ?? null;
        overviewFailed = !overview;
    }
    $effect(() => {
        const id = userId;
        untrack(() => loadOverview(id));
    });

    const editAccounts = (edit: (accounts: LinkedAccount[]) => LinkedAccount[]) => {
        if (!overview) return;
        overview = { ...overview, accounts: edit(overview.accounts) };
        onAccounts?.(userId, overview.accounts);
    };

    const tiles = $derived.by(() => {
        const { cwl, strikes, clanGames } = overview ?? {};
        let placement = "No season";
        if (cwl) {
            if (!cwl.applied) placement = "Not applied";
            else if (!cwl.placed) placement = "Waiting";
            else placement = cwl.placed === cwl.applied ? "Placed" : `${cwl.placed} of ${cwl.applied}`;
        }
        const partly = !!cwl?.placed && cwl.placed < cwl.applied;
        return [
            { icon: "labels/clan-war-league", value: placement, label: partly ? "CWL placed" : "CWL season", tone: "" },
            {
                icon: "labels/attacks",
                value: strikes?.total ? String(Math.round(strikes.total * 10) / 10) : "Clean",
                label: strikes?.atLimit ? "At kick limit" : "Strikes",
                tone: strikes?.total ? TONE_TEXT[strikes.atLimit ? "red" : "amber"] : "",
            },
            { icon: "labels/clan-games", value: clanGames == null ? "No data" : clanGames.toLocaleString(), label: "Clan games", tone: "" },
        ];
    });
    const SHOWN_ACCOUNTS = 3;
    const mainFirst = $derived((overview?.accounts ?? []).toSorted((a, b) => Number(a.isExternal) - Number(b.isExternal)));

    let deletingAccountId = $state<number | null>(null);

    function grouped(accounts: LinkedAccount[]) {
        return [false, true].flatMap((external) => {
            const group = accounts.filter((account) => account.isExternal === external);
            if (!group.length) return [];
            return [
                { key: external ? "external" : "main", external, count: group.length, account: null },
                ...group.map((account) => ({ key: account.id, external, count: 0, account })),
            ];
        });
    }

    async function handleToggleExternal(account: { id: number; cocAccountTag: string; isExternal: boolean }, name: string) {
        togglingExternalId = account.id;
        const nextExternal = !account.isExternal;
        try {
            const resp = await updateCocAccountExternal({ path: { id: account.id }, body: { isExternal: nextExternal } });
            if (resp.data) {
                const { isExternal } = resp.data.data.account;
                editAccounts((accounts) => accounts.map((a) => (a.id === account.id ? { ...a, isExternal } : a)));
                onAccountChanged?.(account.id, isExternal);
                toast.success(`${name} is now ${nextExternal ? "an external" : "a main"} account`, {
                    description: details(name !== account.cocAccountTag && account.cocAccountTag, `Owned by ${user.name}`),
                });
            } else {
                toast.error(`Couldn't make ${name} ${nextExternal ? "an external" : "a main"} account`, { description: errorMessage(resp.error) });
            }
        } catch (err) {
            console.error("Toggle external error:", err);
            toast.error(`Couldn't make ${name} ${nextExternal ? "an external" : "a main"} account`, { description: errorMessage(err) });
        } finally {
            togglingExternalId = null;
        }
    }

    async function handleDeleteAccount(account: { id: number; cocAccountTag: string }, name: string) {
        deletingAccountId = account.id;
        try {
            const resp = await deleteCocAccount({ path: { id: account.id } });
            if (resp.data) {
                toast.success(`${name} is no longer linked to ${user.name}`, {
                    description: name !== account.cocAccountTag ? account.cocAccountTag : undefined,
                });
                editAccounts((accounts) => accounts.filter((a) => a.id !== account.id));
                onAccountChanged?.(account.id, null);
            } else {
                toast.error(`Couldn't delete ${name}`, { description: errorMessage(resp.error) });
            }
        } catch (err) {
            console.error("Delete account error:", err);
            toast.error(`Couldn't delete ${name}`, { description: errorMessage(err) });
        } finally {
            deletingAccountId = null;
        }
    }
</script>

{#snippet accountActions(account: { id: number; cocAccountTag: string; isExternal: boolean }, name: string)}
    <div class="flex shrink-0 items-center">
        <Button
            size="icon"
            variant="ghost"
            class="text-taupe-400"
            href="https://link.clashofclans.com/en/?action=OpenPlayerProfile&tag={encodeURIComponent(account.cocAccountTag)}"
            target="_blank"
            rel="noreferrer"
            tooltip="Open in game"
        >
            <SolarSquareArrowRightUp />
        </Button>
        {#if canToggleExternal}
            <Button
                size="icon"
                variant="ghost"
                class="text-taupe-400"
                disabled={togglingExternalId === account.id}
                onclick={() => handleToggleExternal(account, name)}
                tooltip={account.isExternal ? "Mark as main" : "Mark as external"}
            >
                {#if togglingExternalId === account.id}
                    <Spinner />
                {:else}
                    <SolarTransferVertical />
                {/if}
            </Button>
        {/if}
        {#if canDeleteAccount}
            <ConfirmationDialog
                title="Delete account?"
                description="{name === account.cocAccountTag
                    ? name
                    : `${name} (${account.cocAccountTag})`} will be unlinked from {user.name}, and its CWL applications deleted. This cannot be undone."
                confirmText="Delete account"
                tone="danger"
                onConfirm={() => handleDeleteAccount(account, name)}
            >
                <Button
                    size="icon"
                    variant="ghost-danger"
                    class="text-taupe-400 hover:text-red-400"
                    disabled={deletingAccountId === account.id}
                    tooltip="Delete account"
                >
                    {#if deletingAccountId === account.id}<Spinner />{:else}<SolarTrashBinTrash />{/if}
                </Button>
            </ConfirmationDialog>
        {/if}
    </div>
{/snippet}

{#snippet accountSkeleton()}
    <div class="flex h-16 items-center gap-3 rounded-2xl bg-taupe-800 px-3">
        <div class="size-10 shrink-0 skeleton rounded-xl"></div>
        <div class="flex min-w-0 flex-1 flex-col">
            <div class="flex h-5 items-center"><div class="h-3.5 w-24 skeleton"></div></div>
            <div class="flex h-4 items-center"><div class="h-3 w-28 skeleton"></div></div>
        </div>
    </div>
{/snippet}

{#snippet clanOf(account: LinkedAccount, role: boolean)}
    {#if account.clan}
        <ClanBadge src={account.clan.badge} class="size-4" />
        <span class="truncate">
            {account.clan.name}{role && account.clan.role ? ` · ${CLAN_ROLES[account.clan.role] ?? account.clan.role}` : ""}
        </span>
    {:else}
        <span>{noClanText(account)}</span>
    {/if}
{/snippet}

{#snippet message(text: string)}
    <p class="py-10 text-center text-sm text-taupe-400">{text}</p>
{/snippet}

{#snippet retry()}
    <div class="flex items-center justify-between gap-3 rounded-2xl bg-taupe-800 p-3 text-sm text-taupe-300" role="alert">
        Couldn't load their accounts.
        <Button size="sm" onclick={() => loadOverview(user.id)}><SolarRefresh class="size-4" />Try again</Button>
    </div>
{/snippet}

<div class="flex flex-col gap-5">
    <div class="flex flex-col gap-2">
        <div class="flex gap-2 *:flex-1">
            {#if user.discordId}
                <Button size="sm" href="https://discord.com/users/{user.discordId}" target="_blank" rel="noopener noreferrer">
                    <SimpleIconsDiscord class="size-4" />Discord
                </Button>
            {/if}
            <Button size="sm" href="/admin/audit-log?user={user.id}"><SolarHistory class="size-4" />Activity</Button>
            {#if !isCurrentUser && canImpersonate}
                <Button size="sm" disabled={isProcessing || impersonating} onclick={handleImpersonate}>
                    {#if impersonating}<Spinner class="size-4" />{:else}<SolarIncognito class="size-4" />{/if}
                    Impersonate
                </Button>
            {/if}
        </div>

        {#if !isCurrentUser && canActOnTarget}
            <div class="flex gap-2">
                <Select
                    aria-label="Role"
                    options={assignableRoles}
                    bind:value={() => pickedRole ?? (user.role || "unverified"), (role) => role && onRoleChange(role)}
                    disabled={isProcessing}
                    class="min-w-0 flex-1"
                    triggerClass="h-8 rounded-xl pl-1.5"
                />
                <Button size="sm" variant={user.banned ? "success" : "danger"} disabled={isProcessing} onclick={onBanToggle}>
                    {#if user.banned}<SolarCheckCircle class="size-4" />Unban{:else}<SolarForbiddenCircle class="size-4" />Ban{/if}
                </Button>
                {#if canRemoveRole}
                    <Button size="sm" variant="danger" disabled={isProcessing} onclick={onRemove}>
                        <SolarTrashBinTrash class="size-4" />Remove
                    </Button>
                {/if}
            </div>
        {:else}
            <p class="pt-1 text-xs text-taupe-400">
                {isCurrentUser ? "This is you, so you can't ban or remove this account." : "You can't manage someone at or above your own role."}
            </p>
        {/if}
    </div>

    <Tabs label="Sections" options={tabs} bind:value={() => activeTab, (tab) => (pickedTab = tab)} />

    {#if activeTab === "overview"}
        {#if overviewFailed}
            {@render retry()}
        {:else}
            <dl class="grid grid-cols-3 gap-2" aria-busy={!overview}>
                {#each tiles as { icon, value, label, tone } (icon)}
                    <div class="flex min-w-0 flex-col rounded-2xl bg-taupe-800 p-3">
                        <Icon name={icon} class="mb-1 size-7 bg-contain bg-center" />
                        <dd class={cn("flex h-5 items-center text-sm font-semibold tabular-nums", tone || "text-taupe-50")}>
                            {#if overview}<span class="truncate">{value}</span>{:else}<span class="h-3.5 w-14 skeleton"></span>{/if}
                        </dd>
                        <dt class="order-1 truncate text-xs text-taupe-400">{label}</dt>
                    </div>
                {/each}
            </dl>

            <section class="flex flex-col gap-2">
                <div class="flex h-5 items-center justify-between gap-3">
                    <h3 class="text-sm font-semibold text-taupe-50">Accounts</h3>
                    {#if overview && overview.accounts.length > SHOWN_ACCOUNTS}
                        <button
                            type="button"
                            class="cursor-pointer rounded-lg text-xs font-medium text-taupe-400 transition-colors duration-200 outline-none hover:text-taupe-100 focus-visible:ring-2 focus-visible:ring-taupe-400/70"
                            onclick={() => (pickedTab = "accounts")}
                        >
                            See all {overview.accounts.length}
                        </button>
                    {/if}
                </div>
                {#if !overview}
                    {@render accountSkeleton()}
                {:else}
                    <ul class="flex flex-col gap-1.5">
                        {#each mainFirst.slice(0, SHOWN_ACCOUNTS) as account (account.id)}
                            <li class={cn("flex h-16 items-center gap-3 rounded-2xl px-3", account.isExternal ? "bg-violet-500/15" : "bg-taupe-800")}>
                                <TownHall level={account.townHall} class="size-10" />
                                <div class="flex min-w-0 flex-1 flex-col">
                                    <span class="truncate text-sm font-medium text-taupe-100">{account.name ?? account.cocAccountTag}</span>
                                    <span class="flex min-w-0 items-center gap-1.5 text-xs text-taupe-300">{@render clanOf(account, true)}</span>
                                </div>
                                {#if account.strikes}
                                    <span class="shrink-0 text-xs font-medium tabular-nums {TONE_TEXT.amber}">{strikesText(account.strikes)}</span>
                                {/if}
                            </li>
                        {:else}
                            <li class="rounded-2xl bg-taupe-800 p-3 text-sm text-taupe-400">No linked accounts.</li>
                        {/each}
                    </ul>
                {/if}
            </section>
        {/if}

        <dl
            class="flex flex-col text-sm *:flex *:min-h-9 *:items-center *:justify-between *:gap-4 [&_dt]:flex [&_dt]:shrink-0 [&_dt]:items-center [&_dt]:gap-2 [&_dt]:text-taupe-400 [&_dt_svg]:size-4.5 [&_dt_svg]:shrink-0"
        >
            {#if user.discordNickname}
                <div>
                    <dt><SimpleIconsDiscord />Server nickname</dt>
                    <dd class="min-w-0 truncate">{user.discordNickname}</dd>
                </div>
            {:else if typeof user.inServer === "boolean"}
                <div>
                    <dt><SimpleIconsDiscord />Discord server</dt>
                    <dd class={cn(!user.inServer && TONE_TEXT.amber)}>{user.inServer ? "Member" : "Not in the server"}</dd>
                </div>
            {/if}
            <div>
                <dt><SolarUserId />User ID</dt>
                <dd class="min-w-0"><CopyTag value={user.id} class="*:flex-row-reverse" /></dd>
            </div>
            <div>
                <dt><SolarCalendar />Joined</dt>
                <dd data-tip={formatDateTime(user.createdAt)}>{formatRelativeTime(user.createdAt)}</dd>
            </div>
            <div>
                <dt><SolarClockCircle />Last active</dt>
                {#if lastActiveAt}
                    <dd data-tip={formatDateTime(lastActiveAt)}>{formatRelativeTime(lastActiveAt)}</dd>
                {:else}
                    <dd class="text-taupe-400">No recorded sessions</dd>
                {/if}
            </div>
            {#if user.banned}
                <div>
                    <dt><SolarForbiddenCircle class="text-red-400" />Banned until</dt>
                    <dd class={TONE_TEXT.red}>{user.banExpires ? formatDate(user.banExpires) : "Permanently"}</dd>
                </div>
                {#if user.banReason}
                    <div>
                        <dt><SolarDocumentText />Ban reason</dt>
                        <dd class="min-w-0 py-1.5 text-right wrap-anywhere">{user.banReason}</dd>
                    </div>
                {/if}
            {/if}
        </dl>

        <!-- Still shown if an unverified account holds the grant, so a stale one can be cleared. -->
        {#if canViewApiAccess && (targetCanUseApiKeys || apiAccess)}
            <div class="flex items-center gap-3 rounded-2xl bg-taupe-800 p-3.5">
                <SolarKey class="size-6 shrink-0 {TONE_TEXT[apiAccess ? 'green' : 'ghost']}" />
                <div class="flex min-w-0 flex-1 flex-col gap-0.5 text-sm">
                    <span class="font-medium text-taupe-100">API access</span>
                    <span class="text-xs {targetCanUseApiKeys ? 'text-taupe-400' : TONE_TEXT.amber}">
                        {#if !targetCanUseApiKeys}
                            Unverified, so this does nothing until they're verified.
                        {:else if !canGrantApiAccess}
                            Lets them create API keys.
                        {:else if apiAccess}
                            Turning this off also disables every key they hold.
                        {:else}
                            Lets them create API keys.
                        {/if}
                    </span>
                </div>
                {#if canGrantApiAccess}
                    <Toggle checked={apiAccess} disabled={togglingApiAccess} label="API access" onCheckedChange={toggleApiAccess} />
                {:else}
                    <Badge content={apiAccess ? "Granted" : "Not granted"} variant={apiAccess ? "green" : "ghost"} />
                {/if}
            </div>
        {/if}
    {:else if activeTab === "sessions"}
        {#key user.id}
            <SessionList
                load={async () => {
                    const { data, error } = await authClient.admin.listUserSessions({ userId: user.id });
                    return { sessions: data?.sessions ?? null, error };
                }}
                revoke={({ token }) => authClient.admin.revokeUserSession({ sessionToken: token })}
                revokeAll={() => (isCurrentUser ? authClient.revokeOtherSessions() : authClient.admin.revokeUserSessions({ userId: user.id }))}
                revokeAllLabel={isCurrentUser ? "Sign out other devices" : "Revoke all"}
                revokeAllDescription={isCurrentUser
                    ? "Every device except this one will be signed out and has to log in again."
                    : `${user.name} will be signed out on every device and has to log in again.`}
                compact
                owner={isCurrentUser ? undefined : user.name}
            />
        {/key}
    {:else}
        {#if overviewFailed}
            {@render retry()}
        {:else if !overview}
            <div class="flex flex-col gap-2" aria-busy="true">
                {#each { length: 3 }, i (i)}{@render accountSkeleton()}{/each}
            </div>
        {:else if overview.accounts.length === 0}
            {@render message("No linked Clash of Clans accounts.")}
        {:else}
            <ul class="flex flex-col gap-2">
                {#each grouped(overview.accounts) as { key, external, count, account } (key)}
                    <li
                        class={account ? undefined : "not-first:pt-3"}
                        animate:flip={{ duration: prefersReducedMotion.current ? 0 : 300, easing: cubicOut }}
                    >
                        {#if !account}
                            <h3 class="flex items-center justify-between gap-3 px-1 text-sm font-medium text-taupe-100">
                                <span class="flex items-center gap-1.5">
                                    {#if external}<SolarGlobal class="size-4.5 {TONE_TEXT.purple}" />External accounts{:else}<SolarShieldCheck
                                            class="size-4.5 text-taupe-400"
                                        />Main accounts{/if}
                                </span>
                                <span class="text-xs font-normal text-taupe-400">{external ? "Only for CWL · " : ""}{count}</span>
                            </h3>
                        {:else}
                            <div
                                class={cn(
                                    "flex items-center gap-3 rounded-2xl p-3 pr-1.5 transition-colors duration-300",
                                    external ? "bg-violet-500/15" : "bg-taupe-800",
                                )}
                            >
                                <TownHall level={account.townHall} class="size-10" />
                                <div class="flex min-w-0 flex-1 flex-col">
                                    {#if account.name}<span class="truncate text-sm font-medium text-taupe-100">{account.name}</span>{/if}
                                    <CopyTag value={account.cocAccountTag} />
                                    <span class="flex min-w-0 items-center gap-1.5 text-xs text-taupe-400">{@render clanOf(account, false)}</span>
                                    <span class="truncate text-xs text-taupe-400">
                                        {account.warWeight ? `Weight ${account.warWeight.toLocaleString()}` : "No war weight"}
                                    </span>
                                </div>
                                {@render accountActions(account, account.name ?? account.cocAccountTag)}
                            </div>
                        {/if}
                    </li>
                {/each}
            </ul>
        {/if}
    {/if}
</div>
