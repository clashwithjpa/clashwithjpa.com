<script lang="ts">
    import Badge from "#lib/components/ui/Badge.svelte";
    import Button from "#lib/components/ui/Button.svelte";
    import ConfirmationDialog from "#lib/components/ui/ConfirmationDialog.svelte";
    import Tooltip from "#lib/components/ui/Tooltip.svelte";
    import { keyLevel, maskedKey, SCOPE_LABELS, scopesUpTo, type ApiKeyRow } from "#lib/config/apiKeys.js";
    import { formatDate, formatDateTime, formatRelativeTime } from "#lib/utils.js";
    import SolarChart2 from "~icons/solar/chart-2-bold-duotone";
    import SolarPen from "~icons/solar/pen-bold-duotone";
    import SolarTrashBinTrash from "~icons/solar/trash-bin-trash-bold-duotone";

    let {
        apiKey,
        onRevoke,
        onViewStats,
    }: {
        apiKey: ApiKeyRow;
        onRevoke: (keyId: string) => unknown;
        onViewStats: (apiKey: ApiKeyRow) => void;
    } = $props();

    const level = $derived(keyLevel(apiKey));
    const levelTooltip = $derived.by(() => {
        if (!level) return "";
        const included = scopesUpTo(level).filter((scope) => scope !== level);
        const { description } = SCOPE_LABELS[level];
        return included.length ? `${description} Includes ${included.map((scope) => SCOPE_LABELS[scope].label).join(", ")}.` : description;
    });
    const EXPIRING_MS = 7 * 24 * 60 * 60 * 1000;
    const timeLeft = $derived(apiKey.expiresAt ? new Date(apiKey.expiresAt).getTime() - Date.now() : Infinity);
    const expired = $derived(timeLeft < 0);
    const status = $derived(
        expired
            ? ({ label: "Expired", variant: "red", hint: "" } as const)
            : !apiKey.enabled
              ? ({ label: "Disabled", variant: "red", hint: "Turned off because API access was revoked" } as const)
              : timeLeft < EXPIRING_MS
                ? ({ label: "Expires soon", variant: "amber", hint: "" } as const)
                : ({ label: "Active", variant: "green", hint: "" } as const),
    );
</script>

{#snippet fact(label: string, value: string, date?: string | Date | null)}
    <div class="flex min-w-0 flex-col">
        <dt class="text-xs text-taupe-400">{label}</dt>
        <dd class="truncate text-sm text-taupe-100">
            <Tooltip title={formatDateTime(date)} disabled={!date} placement="top"><span>{value}</span></Tooltip>
        </dd>
    </div>
{/snippet}

<article class="flex h-full min-w-0 flex-col gap-4 rounded-3xl bg-taupe-900 p-5">
    <header class="flex items-start justify-between gap-3">
        <div class="min-w-0">
            <h3 class="truncate font-semibold text-taupe-50">{apiKey.name ?? "Unnamed key"}</h3>
            <p class="truncate font-mono text-xs text-taupe-400">{maskedKey(apiKey)}</p>
        </div>
        <Tooltip title={status.hint} disabled={!status.hint} placement="top"><Badge variant={status.variant} content={status.label} /></Tooltip>
    </header>

    <div class="flex flex-wrap gap-1.5">
        {#if level}
            <Tooltip title={levelTooltip} placement="top">
                <Badge variant={SCOPE_LABELS[level].variant} icon={SCOPE_LABELS[level].icon} content={SCOPE_LABELS[level].label} />
            </Tooltip>
            {#if SCOPE_LABELS[level].writes}
                <Tooltip title="Can change data, not just read it" placement="top">
                    <Badge variant="amber" content="Writes" icon={SolarPen} />
                </Tooltip>
            {/if}
        {:else}
            <p class="text-sm text-taupe-400">No access level, so it can't call anything.</p>
        {/if}
    </div>

    <dl class="grid grid-cols-2 gap-x-4 gap-y-3">
        {@render fact("Requests", (apiKey.requestCount ?? 0).toLocaleString())}
        {@render fact("Last used", apiKey.lastRequest ? formatRelativeTime(apiKey.lastRequest) : "Never", apiKey.lastRequest)}
        {@render fact("Created", formatDate(apiKey.createdAt), apiKey.createdAt)}
        {@render fact(expired ? "Expired" : "Expires", apiKey.expiresAt ? formatDate(apiKey.expiresAt) : "Never", apiKey.expiresAt)}
    </dl>

    <div class="mt-auto flex gap-2">
        <Button class="flex-1" onclick={() => onViewStats(apiKey)}><SolarChart2 class="size-4.5" />Usage</Button>
        <ConfirmationDialog
            title="Revoke this key?"
            description="Anything using {apiKey.name ?? 'it'} stops working right away. This cannot be undone."
            confirmText="Revoke"
            tone="danger"
            onConfirm={() => onRevoke(apiKey.id)}
        >
            <Button variant="ghost-danger" class="px-3 text-taupe-400 hover:text-red-400" tooltip="Revoke key">
                <SolarTrashBinTrash class="size-4.5" />
            </Button>
        </ConfirmationDialog>
    </div>
</article>
