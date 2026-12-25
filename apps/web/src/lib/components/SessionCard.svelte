<script lang="ts">
    import Badge from "#lib/components/ui/Badge.svelte";
    import Button from "#lib/components/ui/Button.svelte";
    import ConfirmationDialog from "#lib/components/ui/ConfirmationDialog.svelte";
    import Spinner from "#lib/components/ui/Spinner.svelte";
    import Tooltip from "#lib/components/ui/Tooltip.svelte";
    import { cn, formatDateTime, formatRelativeTime, formatTimeLeft } from "#lib/utils.js";
    import { describeClient, isExpired, type SessionRow } from "#lib/utils/sessions.js";
    import SolarIncognito from "~icons/solar/incognito-bold-duotone";
    import SolarLogout2 from "~icons/solar/logout-2-bold-duotone";
    import SolarTrashBinTrash from "~icons/solar/trash-bin-trash-bold-duotone";

    interface Props {
        session: SessionRow;
        isCurrent?: boolean;
        compact?: boolean;
        onRevoke: (session: SessionRow) => Promise<void>;
    }

    let { session, isCurrent = false, compact = false, onRevoke }: Props = $props();

    const DAY_MS = 24 * 60 * 60 * 1000;

    const client = $derived(describeClient(session.userAgent));
    const expired = $derived(isExpired(session));
    // The server only touches `updatedAt` once a day, so anything more precise within that day would be wrong.
    const lastActive = $derived.by(() => {
        if (isCurrent) return "Active now";
        if (Date.now() - new Date(session.updatedAt).getTime() < DAY_MS) return "Active within a day";
        return `Active ${formatRelativeTime(session.updatedAt)}`;
    });
    const place = $derived([session.location !== undefined && (session.location ?? "Unknown location"), client.device].filter(Boolean).join(" · "));
    const action = $derived(
        isCurrent
            ? { label: "Log out", title: "Log out?", description: "You'll be signed out on this device.", Icon: SolarLogout2 }
            : {
                  label: "Revoke",
                  title: "Revoke session?",
                  description: `${client.browser} on ${client.os} will be signed out and has to log in again.`,
                  Icon: SolarTrashBinTrash,
              },
    );

    let revoking = $state(false);

    async function revoke() {
        revoking = true;
        await onRevoke(session);
        revoking = false;
    }
</script>

<article
    class={cn("flex items-center gap-3", compact ? "rounded-2xl bg-taupe-800 p-3" : "h-full rounded-3xl bg-taupe-900 p-4", expired && "opacity-60")}
>
    <div class={cn("grid size-10 shrink-0 place-items-center rounded-2xl", compact ? "bg-taupe-700" : "bg-taupe-800")}>
        <client.BrowserIcon class="size-5.5 text-taupe-300" />
    </div>
    <div class="min-w-0 flex-1">
        <div class="flex min-h-6 items-center gap-2">
            <h3 class="truncate text-sm font-medium text-taupe-50">{client.browser} on {client.os}</h3>
            {#if isCurrent}<Badge variant="green" content="This device" />{/if}
            {#if session.impersonatedBy}
                <Tooltip title="An admin impersonating this user" placement="top">
                    <Badge variant="purple" icon={SolarIncognito} iconSize="size-4" />
                </Tooltip>
            {/if}
        </div>
        <p class="truncate text-xs text-taupe-400">{place}</p>
        <p class="text-xs text-taupe-400">
            <Tooltip title={formatDateTime(session.updatedAt)} placement="top"><span>{lastActive}</span></Tooltip> ·
            <Tooltip
                title="Signed in {formatDateTime(session.createdAt)}, {expired ? 'expired' : 'expires'} {formatDateTime(session.expiresAt)}"
                placement="top"
            >
                <span>{expired ? `expired ${formatRelativeTime(session.expiresAt)}` : `expires ${formatTimeLeft(session.expiresAt)}`}</span>
            </Tooltip>
        </p>
    </div>
    {#if !expired}
        <ConfirmationDialog title={action.title} description={action.description} confirmText={action.label} tone="danger" onConfirm={revoke}>
            <Button
                size="icon"
                variant="ghost-danger"
                class="text-taupe-400 hover:text-red-400"
                disabled={revoking}
                tooltip={action.label}
                tooltipPlacement="top"
            >
                {#if revoking}<Spinner />{:else}<action.Icon />{/if}
            </Button>
        </ConfirmationDialog>
    {/if}
</article>
