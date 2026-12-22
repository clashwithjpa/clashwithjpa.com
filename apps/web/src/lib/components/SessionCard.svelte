<script lang="ts">
    import Badge from "#lib/components/ui/Badge.svelte";
    import Button from "#lib/components/ui/Button.svelte";
    import ConfirmationDialog from "#lib/components/ui/ConfirmationDialog.svelte";
    import Spinner from "#lib/components/ui/Spinner.svelte";
    import Tooltip from "#lib/components/ui/Tooltip.svelte";
    import { cn, formatDateTime, formatRelativeTime, formatTimeLeft } from "#lib/utils.js";
    import { describeClient, isExpired, type SessionRow } from "#lib/utils/sessions.js";
    import TablerCalendarClock from "~icons/tabler/calendar-clock";
    import TablerCalendarX from "~icons/tabler/calendar-x";
    import TablerClock from "~icons/tabler/clock";
    import TablerLogout2 from "~icons/tabler/logout-2";
    import TablerMapPin from "~icons/tabler/map-pin";
    import TablerPointFilled from "~icons/tabler/point-filled";
    import TablerSpy from "~icons/tabler/spy";
    import TablerTrash from "~icons/tabler/trash";

    interface Props {
        session: SessionRow;
        isCurrent?: boolean;
        compact?: boolean;
        onRevoke: (session: SessionRow) => Promise<void>;
    }

    let { session, isCurrent = false, compact = false, onRevoke }: Props = $props();

    const DAY_MS = 24 * 60 * 60 * 1000;

    const client = $derived(describeClient(session.userAgent));
    const location = $derived(session.location ?? "Unknown location");
    const expired = $derived(isExpired(session));
    // The server only touches `updatedAt` once a day, so anything more precise within that day would be wrong.
    const lastActive = $derived.by(() => {
        if (isCurrent) return "Now";
        if (Date.now() - new Date(session.updatedAt).getTime() < DAY_MS) return "Within a day";
        return formatRelativeTime(session.updatedAt);
    });
    const details = $derived([
        { label: "Last Active", Icon: TablerClock, value: lastActive, date: session.updatedAt },
        { label: "Signed In", Icon: TablerCalendarClock, value: formatRelativeTime(session.createdAt), date: session.createdAt },
        {
            label: expired ? "Expired" : "Expires",
            Icon: TablerCalendarX,
            value: expired ? formatRelativeTime(session.expiresAt) : formatTimeLeft(session.expiresAt),
            date: session.expiresAt,
        },
    ]);

    const action = $derived(
        isCurrent
            ? { label: "Log out", title: "Log out?", description: "You'll be signed out on this device.", Icon: TablerLogout2 }
            : {
                  label: "Revoke",
                  title: "Revoke session?",
                  description: `${client.browser} on ${client.os} will be signed out and has to log in again.`,
                  Icon: TablerTrash,
              },
    );

    let revoking = $state(false);

    async function handleRevoke() {
        revoking = true;
        await onRevoke(session);
        revoking = false;
    }
</script>

{#snippet place()}
    {#if session.location !== undefined}
        <Tooltip title={location} placement="top" class="flex max-w-full items-center gap-1 text-xs text-stone-400">
            <TablerMapPin class="size-3.5 shrink-0" />
            <span class="truncate">{location}</span>
        </Tooltip>
    {/if}
{/snippet}

{#snippet rows()}
    {#each details as { label, Icon, value, date } (label)}
        <div class="flex items-center justify-between gap-2 text-stone-200">
            <span class="flex items-center gap-1 font-medium text-stone-400">
                <Icon class="size-4" />
                {label}
            </span>
            <Tooltip title={formatDateTime(date)} placement="top">
                <span class="cursor-help">{value}</span>
            </Tooltip>
        </div>
    {/each}
{/snippet}

{#snippet actions()}
    {#if !expired}
        <ConfirmationDialog
            title={action.title}
            class={compact ? "" : "w-full"}
            description={action.description}
            confirmText={action.label}
            onConfirm={handleRevoke}
        >
            <Button
                size={compact ? "icon" : "base"}
                variant="danger"
                class={compact ? "" : "w-full gap-2"}
                disabled={revoking}
                tooltip={compact ? action.label : ""}
                tooltipPlacement="bottom"
            >
                {#if revoking}
                    <Spinner class="size-5" />
                {:else}
                    <action.Icon class="size-5" />
                {/if}
                {#if !compact}
                    {action.label}
                {/if}
            </Button>
        </ConfirmationDialog>
    {/if}
{/snippet}

{#if compact}
    <div class={cn("rounded-lg bg-stone-800 px-3 py-2", expired && "opacity-60")}>
        <div class="flex flex-wrap items-start justify-between gap-2">
            <div class="flex min-w-28 flex-1 items-center gap-2">
                <div class="flex size-10 shrink-0 items-center justify-center rounded-lg bg-stone-700/50 text-stone-300">
                    <client.BrowserIcon class="size-6" />
                </div>
                <div class="min-w-0">
                    <div class="flex items-center gap-2">
                        <p class="flex min-w-0 items-center gap-1 text-sm font-medium text-stone-50">
                            <client.DeviceIcon class="size-4 shrink-0 text-stone-400" />
                            <span class="truncate">{client.os} • {client.browser}</span>
                        </p>
                        {#if isCurrent}
                            <Badge variant="green" content="Current" icon={TablerPointFilled} />
                        {/if}
                        {#if session.impersonatedBy}
                            <Tooltip title="An admin impersonating this user" placement="top" class="cursor-help">
                                <Badge variant="purple" icon={TablerSpy} iconSize="size-4" />
                            </Tooltip>
                        {/if}
                    </div>
                    {@render place()}
                </div>
            </div>
            <div class="ml-auto flex shrink-0 items-center gap-2">
                {@render actions()}
            </div>
        </div>
        <div class="mt-2 flex flex-col gap-1 border-t border-stone-700/50 pt-2 text-xs">
            {@render rows()}
        </div>
    </div>
{:else}
    <div class="flex h-full min-h-40 min-w-0 flex-col gap-4 rounded-lg border-2 border-stone-700/50 bg-stone-900 p-4">
        <div class="flex items-start justify-between gap-4">
            <div class="flex min-w-0 flex-col items-start justify-center gap-1">
                <h3 class="flex w-full min-w-0 items-center gap-2 text-lg font-semibold">
                    <client.DeviceIcon class="size-6 shrink-0 text-stone-200" />
                    <span class="truncate">{client.os}</span>
                    <span class="select-none">•</span>
                    <client.BrowserIcon class="size-6 shrink-0" />
                    <span class="truncate">{client.browser}</span>
                </h3>
                {@render place()}
            </div>
            {#if isCurrent}
                <Badge variant="green" content="Current" icon={TablerPointFilled} />
            {/if}
        </div>

        <hr class="border-stone-700/50" />

        <div class="flex flex-col gap-2 text-sm">
            {@render rows()}
        </div>

        <div class="mt-auto flex gap-2 pt-2">
            {@render actions()}
        </div>
    </div>
{/if}
