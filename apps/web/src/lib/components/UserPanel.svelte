<script lang="ts" module>
    import type { UserWithRole } from "better-auth/plugins";

    export type ManagedUser = UserWithRole & {
        discordId?: string | null;
        discordNickname?: string;
        /** `null` when Discord couldn't be asked. */
        inServer?: boolean | null;
        lastActiveAt?: string | Date | null;
        apiAccess?: boolean | null;
        accounts?: {
            tag: string;
            name: string | null;
            townHall: number;
            isExternal: boolean;
            seen: boolean;
            clan: { name: string; badge: string | null } | null;
        }[];
        strikes?: { total: number; atLimit: boolean };
    };
    export type UserChange = "banned" | "unbanned" | "removed" | "role" | "api-access";
</script>

<script lang="ts">
    import { authClient } from "#lib/auth.js";
    import BanDialog from "#lib/components/BanDialog.svelte";
    import CopyTag from "#lib/components/grid/CopyTag.svelte";
    import SidePanel from "#lib/components/shell/SidePanel.svelte";
    import Avatar from "#lib/components/ui/Avatar.svelte";
    import Badge from "#lib/components/ui/Badge.svelte";
    import Dialog from "#lib/components/ui/Dialog.svelte";
    import RoleBadge, { ROLE_DETAILS } from "#lib/components/ui/RoleBadge.svelte";
    import UserManagementSidebar from "#lib/components/UserManagementSidebar.svelte";
    import type { Role } from "#lib/config/roles.js";
    import { toast } from "#lib/toast.js";
    import { errorMessage } from "#lib/utils.js";
    import { getAdminUsers } from "@repo/clashofclans-client";
    import SolarArrowRight from "~icons/solar/arrow-right-linear";

    let {
        onChanged,
        onAccountChanged,
        onAccounts,
    }: {
        onChanged?: (change: UserChange, user: ManagedUser) => void;
        /** `isExternal` is `null` once the account is deleted. */
        onAccountChanged?: (id: number, isExternal: boolean | null) => void;
        onAccounts?: (userId: string, accounts: NonNullable<ManagedUser["accounts"]>) => void;
    } = $props();

    const session = authClient.useSession();
    let panel = $state<SidePanel>();
    let banDialog = $state<BanDialog>();
    let user = $state<ManagedUser | null>(null);
    let busyId = $state<string | null>(null);
    let removing = $state<ManagedUser | null>(null);
    let removeOpen = $state(false);
    let roleChange = $state<{ user: ManagedUser; from: string; to: string } | null>(null);
    let roleOpen = $state(false);
    let changingRole = $state(false);

    async function fetchUsers(query: { id: string } | { search: string }) {
        const response = await getAdminUsers({ query: { ...query, limit: 1 } });
        if (!response.data) throw new Error(errorMessage(response.error));
        return response.data.data.users as ManagedUser[];
    }
    const fetchUser = async (id: string) => (await fetchUsers({ id }))[0];

    export async function open(target: string | ManagedUser) {
        if (typeof target !== "string") {
            user = target;
            panel?.open(target.id);
            return;
        }
        await openFound(() => fetchUser(target));
    }

    export async function openByDiscord(discordId: string) {
        await openFound(async () => (await fetchUsers({ search: discordId })).find((u) => u.discordId === discordId));
    }

    async function openFound(find: () => Promise<ManagedUser | undefined>) {
        try {
            const found = await find();
            if (!found) throw new Error("This user no longer exists");
            user = found;
            panel?.open(found.id);
        } catch (error) {
            toast.error("Couldn't open this member", { description: errorMessage(error) });
        }
    }

    export function isOpenFor(id: string) {
        return !!panel?.isOpenFor(id);
    }

    async function changed(change: UserChange, id: string) {
        const found = await fetchUser(id).catch(() => undefined);
        if (!found) return;
        if (user?.id === id) user = { ...user, ...found };
        onChanged?.(change, found);
    }

    export async function toggleBan(target: ManagedUser) {
        if (!target.banned) {
            banDialog?.open({ userId: target.id, name: target.name });
            return;
        }
        busyId = target.id;
        const { error } = await authClient.admin.unbanUser({ userId: target.id });
        if (error) toast.error(`Couldn't unban ${target.name}`, { description: error.message });
        else {
            toast.success(`${target.name} has been unbanned`);
            await changed("unbanned", target.id);
        }
        busyId = null;
    }

    export function askRemove(target: ManagedUser) {
        removing = target;
        removeOpen = true;
    }

    async function remove() {
        const target = removing;
        if (!target) return;
        busyId = target.id;
        const { error } = await authClient.admin.removeUser({ userId: target.id });
        if (error) toast.error(`Couldn't remove ${target.name}`, { description: error.message });
        else {
            toast.success(`${target.name} has been removed`);
            if (user?.id === target.id) panel?.close();
            onChanged?.("removed", target);
        }
        busyId = null;
    }

    async function changeRole() {
        const change = roleChange;
        if (!change) return;
        const { user: target, from, to } = change;
        busyId = target.id;
        changingRole = true;
        const { error } = await authClient.admin.setRole({
            userId: target.id,
            role: to as Parameters<typeof authClient.admin.setRole>[0]["role"],
        });
        if (error) toast.error(`Couldn't change the role of ${target.name}`, { description: error.message });
        else {
            const label = (role: string) => ROLE_DETAILS[role as keyof typeof ROLE_DETAILS]?.label.toLowerCase() ?? role;
            toast.success(`${target.name} is now ${label(to)}`, { description: `Was ${label(from)}` });
            await changed("role", target.id);
        }
        changingRole = false;
        busyId = null;
    }
</script>

<SidePanel bind:this={panel} title={user?.name} stacked>
    {#snippet lead()}
        <Avatar src={user?.image} discordId={user?.discordId} role={(user?.role || "unverified") as Role} size="md" />
    {/snippet}
    {#snippet sub()}
        <div class="flex min-w-0 items-center gap-2">
            {#if user?.discordId}<CopyTag value={user.discordId} />{/if}
            {#if user?.banned}<Badge variant="red" content="Banned" />{/if}
        </div>
    {/snippet}
    {#if user}
        {const shown = $derived(user)}
        <UserManagementSidebar
            user={shown}
            pickedRole={roleOpen || changingRole ? roleChange?.to : undefined}
            onBanToggle={() => toggleBan(shown)}
            onRemove={() => askRemove(shown)}
            onRoleChange={(to) => {
                roleChange = { user: shown, from: shown.role || "unverified", to };
                roleOpen = true;
            }}
            onApiAccessChange={() => changed("api-access", shown.id)}
            {onAccountChanged}
            onAccounts={(id, accounts) =>
                onAccounts?.(
                    id,
                    accounts.map(({ cocAccountTag: tag, name, townHall, isExternal, seen, clan }) => ({
                        tag,
                        name,
                        townHall,
                        isExternal,
                        seen,
                        clan,
                    })),
                )}
            isCurrentUser={shown.id === $session.data?.user?.id}
            isProcessing={busyId === shown.id}
        />
    {/if}
</SidePanel>

<BanDialog bind:this={banDialog} onBanned={(id) => changed("banned", id)} />

<Dialog
    bind:open={removeOpen}
    title="Remove {removing?.name ?? 'user'}?"
    description="This permanently deletes their clash accounts, applications, CWL sign-ups and bonuses, community posts and comments. It can't be undone. To only take away their access, ban them instead."
    confirmText="Remove user"
    tone="danger"
    alert
    onConfirm={remove}
/>

<Dialog
    bind:open={roleOpen}
    title="Change role?"
    description={roleChange ? `${roleChange.user.name} gets the permissions of the new role right away.` : ""}
    confirmText="Change role"
    onConfirm={changeRole}
>
    {#if roleChange}
        <div class="flex items-center justify-center gap-3">
            <RoleBadge role={roleChange.from} />
            <SolarArrowRight class="size-5 shrink-0 text-taupe-400" />
            <RoleBadge role={roleChange.to} />
        </div>
    {/if}
</Dialog>
