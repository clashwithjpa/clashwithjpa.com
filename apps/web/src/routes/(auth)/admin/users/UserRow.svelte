<script lang="ts">
    import CopyTag from "#lib/components/grid/CopyTag.svelte";
    import CwlNicknameCell from "#lib/components/grid/CwlNicknameCell.svelte";
    import ActionMenu from "#lib/components/ui/ActionMenu.svelte";
    import Avatar from "#lib/components/ui/Avatar.svelte";
    import Badge from "#lib/components/ui/Badge.svelte";
    import { ROLE_DETAILS } from "#lib/components/ui/RoleBadge.svelte";
    import { TONE_TEXT } from "#lib/components/ui/tones.js";
    import type { ManagedUser } from "#lib/components/UserPanel.svelte";
    import { ROLE_LEVELS, roleLevel, type Role } from "#lib/config/roles.js";
    import { cn, formatDateTime, formatRelativeTime } from "#lib/utils.js";
    import { strikesText } from "#lib/utils/game.js";
    import SolarCheckCircle from "~icons/solar/check-circle-bold-duotone";
    import SolarForbiddenCircle from "~icons/solar/forbidden-circle-bold-duotone";
    import SolarKey from "~icons/solar/key-bold-duotone";
    import SolarTrashBinTrash from "~icons/solar/trash-bin-trash-bold-duotone";
    import AccountsCard from "./AccountsCard.svelte";
    import { ROW } from "./row";

    let {
        user,
        me,
        nicknamesLoading,
        selected,
        onOpen,
        onToggleBan,
        onRemove,
    }: {
        user: ManagedUser;
        me: { id: string; role?: string | null } | undefined;
        nicknamesLoading: boolean;
        selected: boolean;
        onOpen: () => void;
        onToggleBan: () => void;
        onRemove: () => void;
    } = $props();

    const role = $derived((user.role || "unverified") as Role);
    const roleLabel = $derived((ROLE_DETAILS[role] ?? ROLE_DETAILS.unverified).label);
    const manageable = $derived(!!me && user.id !== me.id && roleLevel(user.role) < roleLevel(me.role));
    const canRemove = $derived(roleLevel(me?.role) >= ROLE_LEVELS.admin);

    const accounts = $derived(user.accounts ?? []);
    const strikes = $derived(user.strikes?.total ? strikesText(user.strikes.total) : null);
    const strikeTone = $derived(strikes ? TONE_TEXT[user.strikes?.atLimit ? "red" : "amber"] : "text-taupe-500");

    const actions = $derived([
        user.banned
            ? { value: "ban" as const, label: "Unban", icon: SolarCheckCircle }
            : { value: "ban" as const, label: "Ban", icon: SolarForbiddenCircle, tone: "danger" as const },
        ...(canRemove ? [{ value: "remove" as const, label: "Remove", icon: SolarTrashBinTrash, tone: "danger" as const }] : []),
    ]);
</script>

<!-- The button below is the keyboard way in. This catches clicks on parts with a tooltip. -->
<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_noninteractive_element_interactions -->
<li
    onclick={(e) => !(e.target as Element).closest("button") && onOpen()}
    data-avatar-host
    class={cn(ROW, "relative cursor-pointer rounded-2xl transition-colors duration-150 hover:bg-taupe-800", selected && "bg-taupe-800")}
>
    <button
        type="button"
        data-row={user.id}
        class="absolute inset-0 cursor-pointer rounded-2xl outline-none focus-visible:ring-2 focus-visible:ring-taupe-400/70 focus-visible:ring-inset"
        aria-label="Manage {user.name}, {roleLabel}"
        aria-pressed={selected}
        onclick={onOpen}
    ></button>

    <div class="pointer-events-none flex min-w-0 items-center gap-3">
        <span class="pointer-events-auto relative" data-tip={roleLabel}>
            <Avatar src={user.image || null} discordId={user.discordId ?? undefined} {role} size="xs" class="size-9" />
        </span>
        <div class="flex min-w-0 flex-col">
            <span class="flex min-w-0 items-center gap-1.5">
                <span class="truncate text-sm font-medium text-taupe-50">{user.name || "Unknown"}</span>
                {#if user.apiAccess}
                    <SolarKey
                        class="pointer-events-auto relative size-4 shrink-0 {TONE_TEXT.green}"
                        data-tip="Can create API keys"
                        aria-label="Can create API keys"
                    />
                {/if}
                {#if user.banned}<Badge variant="red" content="Banned" />{/if}
            </span>
            {#if user.inServer === false}
                <div class="flex @3xl:hidden"><Badge variant="amber" content="Not in server" /></div>
            {:else if user.discordNickname}
                <span class="truncate text-xs text-taupe-400 @5xl:hidden">{user.discordNickname}</span>
            {/if}
            {#if user.discordId}
                <CopyTag
                    value={user.discordId}
                    class={cn(
                        "pointer-events-auto relative w-fit max-w-full",
                        user.inServer === false ? "hidden @3xl:flex" : user.discordNickname && "hidden @5xl:flex",
                    )}
                />
            {/if}
        </div>
    </div>

    <div class="pointer-events-none flex flex-col items-end @3xl:items-start">
        {#if accounts.length}
            <AccountsCard {accounts} />
        {:else}
            <span class="hidden text-xs text-taupe-500 @3xl:block">No accounts</span>
        {/if}
        {#if strikes}<span class="text-xs tabular-nums @3xl:hidden {strikeTone}">{strikes}</span>{/if}
    </div>

    <div class="pointer-events-none hidden text-xs text-taupe-500 @3xl:flex">
        {#if user.inServer === false}
            <Badge variant="amber" content="Not in server" />
        {:else}
            {user.inServer ? "In server" : "-"}
        {/if}
    </div>

    <div class="pointer-events-none hidden text-xs tabular-nums @3xl:block {strikeTone}">{strikes ?? "Clean"}</div>

    <div class="pointer-events-none hidden min-w-0 text-sm text-taupe-200 @5xl:block">
        <CwlNicknameCell value={user.discordNickname} loading={nicknamesLoading} />
    </div>

    <div class="pointer-events-none hidden min-w-0 truncate text-xs text-taupe-400 @3xl:block">
        {#if user.lastActiveAt}
            <span class="pointer-events-auto relative" data-tip={formatDateTime(user.lastActiveAt)}>{formatRelativeTime(user.lastActiveAt)}</span>
        {:else}
            Never
        {/if}
    </div>

    {#if manageable}
        <ActionMenu
            label="Actions for {user.name}"
            items={actions}
            onSelect={(action) => (action === "ban" ? onToggleBan() : onRemove())}
            class="relative hover:bg-taupe-700 data-[state=open]:bg-taupe-700"
        />
    {:else}
        <span></span>
    {/if}
</li>
