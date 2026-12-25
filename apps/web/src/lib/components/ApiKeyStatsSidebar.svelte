<script lang="ts">
    import Badge from "#lib/components/ui/Badge.svelte";
    import Button from "#lib/components/ui/Button.svelte";
    import { TONE_TEXT } from "#lib/components/ui/tones.js";
    import Tooltip from "#lib/components/ui/Tooltip.svelte";
    import { keyLevel, SCOPE_LABELS, scopesUpTo, STATUS_CLASS_COLORS, type ApiKeyRow } from "#lib/config/apiKeys.js";
    import { formatDateTime, formatRelativeTime } from "#lib/utils.js";
    import {
        getApiKeyUsageDaily,
        getApiKeyUsageEndpoints,
        getApiKeyUsageStatus,
        getApiKeyUsageSummary,
        type GetApiKeyUsageDailyResponse,
        type GetApiKeyUsageEndpointsResponse,
        type GetApiKeyUsageStatusResponse,
        type GetApiKeyUsageSummaryResponse,
    } from "@repo/clashofclans-client";
    import { curveMonotoneX } from "d3-shape";
    import { AreaChart } from "layerchart";
    import SolarRefresh from "~icons/solar/refresh-linear";

    let { apiKey }: { apiKey: ApiKeyRow } = $props();

    type Summary = GetApiKeyUsageSummaryResponse["data"];
    type DailyPoint = GetApiKeyUsageDailyResponse["data"]["data"][number];
    type EndpointPoint = GetApiKeyUsageEndpointsResponse["data"]["data"][number];
    type StatusPoint = GetApiKeyUsageStatusResponse["data"]["data"][number];

    const WINDOW_DAYS = 30;
    const hadRecentTraffic = $derived(apiKey.lastRequest != null && Date.now() - new Date(apiKey.lastRequest).getTime() < WINDOW_DAYS * 86_400_000);
    const ENDPOINT_LIMIT = 8;

    let summary = $state<Summary | null>(null);
    let daily = $state<DailyPoint[] | null>(null);
    let endpoints = $state<EndpointPoint[] | null>(null);
    let statuses = $state<StatusPoint[] | null>(null);
    let loading = $state(true);
    let refreshing = $state(false);

    const level = $derived(keyLevel(apiKey));
    const includedLabel = $derived.by(() => {
        const included = level ? scopesUpTo(level).filter((scope) => scope !== level) : [];
        return included.length ? `Includes ${included.map((scope) => SCOPE_LABELS[scope].label).join(", ")}` : "";
    });
    const statusColor = (statusClass: string) => STATUS_CLASS_COLORS[statusClass] ?? "var(--color-taupe-400)";

    async function load(keyId: string) {
        const [summaryResp, dailyResp, endpointsResp, statusResp] = await Promise.allSettled([
            getApiKeyUsageSummary({ query: { keyId, days: WINDOW_DAYS } }),
            getApiKeyUsageDaily({ query: { keyId, days: WINDOW_DAYS } }),
            getApiKeyUsageEndpoints({ query: { keyId, days: WINDOW_DAYS, limit: ENDPOINT_LIMIT } }),
            getApiKeyUsageStatus({ query: { keyId, days: WINDOW_DAYS } }),
        ]);

        if (apiKey.id !== keyId) return;
        if (summaryResp.status === "fulfilled" && summaryResp.value.data) summary = summaryResp.value.data.data;
        if (dailyResp.status === "fulfilled" && dailyResp.value.data) daily = dailyResp.value.data.data.data;
        if (endpointsResp.status === "fulfilled" && endpointsResp.value.data) endpoints = endpointsResp.value.data.data.data;
        if (statusResp.status === "fulfilled" && statusResp.value.data) statuses = statusResp.value.data.data.data;
    }

    $effect(() => {
        const keyId = apiKey.id;
        loading = true;
        summary = daily = endpoints = statuses = null;
        load(keyId).then(() => {
            if (apiKey.id === keyId) loading = false;
        });
    });

    async function refresh() {
        if (loading || refreshing) return;
        refreshing = true;
        try {
            await load(apiKey.id);
            now = Date.now();
        } finally {
            refreshing = false;
        }
    }

    const shortDate = (d: Date) => d.toLocaleDateString("en-US", { month: "short", day: "numeric" });
    const dailyData = $derived(daily?.length ? daily.map((p) => ({ date: new Date(p.date), count: p.count })) : null);
    const topCount = $derived(Math.max(1, ...(endpoints ?? []).map((e) => e.count)));
    const statusTotal = $derived((statuses ?? []).reduce((sum, s) => sum + s.count, 0));
    const share = (count: number) => {
        const percent = (count / statusTotal) * 100;
        return percent > 0 && percent < 1 ? "<1%" : `${Math.round(percent)}%`;
    };

    let now = $state(Date.now());
    $effect(() => {
        const id = setInterval(() => (now = Date.now()), 15_000);
        return () => clearInterval(id);
    });

    function formatDuration(ms: number): string {
        const minutes = Math.round(ms / 60_000);
        if (minutes < 1) return `${Math.max(1, Math.round(ms / 1000))}s`;
        if (minutes < 60) return `${minutes} min`;
        const hours = minutes / 60;
        return `${Number.isInteger(hours) ? hours : hours.toFixed(1)} hr`;
    }

    const windowLabel = $derived(summary?.rateLimitTimeWindow ? formatDuration(summary.rateLimitTimeWindow) : null);

    const resetLabel = $derived.by(() => {
        if (!summary?.rateLimitResetAt) return null;
        const remainingMs = new Date(summary.rateLimitResetAt).getTime() - now;
        return remainingMs <= 0 ? "resets on next request" : `resets in ${formatDuration(remainingMs)}`;
    });

    const resetTooltip = $derived.by(() => {
        if (!summary?.rateLimitResetAt) return "";
        const resetAt = new Date(summary.rateLimitResetAt);
        if (resetAt.getTime() - now <= 0) return "Resets on the next request";
        return `Resets ${formatDateTime(resetAt)}`;
    });

    const lastUsedLabel = $derived.by(() => {
        // Read so the label re-derives on each tick.
        void now;
        return summary?.lastRequest ? formatRelativeTime(summary.lastRequest) : "Never";
    });

    const usedPercent = $derived(
        summary?.rateLimitRemaining != null && summary.rateLimitMax
            ? Math.max(0, Math.min(100, Math.round((summary.windowRequests / summary.rateLimitMax) * 100)))
            : null,
    );

    const meterColor = $derived(usedPercent === null ? "" : usedPercent >= 90 ? "bg-red-500" : usedPercent >= 70 ? "bg-amber-500" : "bg-emerald-500");
</script>

{#snippet stat(label: string, value: string, valueClass = "")}
    <div class="flex min-w-0 flex-col">
        <dt class="truncate text-xs text-taupe-400">{label}</dt>
        <dd class="truncate text-sm font-semibold text-taupe-50 tabular-nums {valueClass}">{value}</dd>
    </div>
{/snippet}

<div class="flex flex-col gap-5">
    <section class="flex flex-col overflow-clip rounded-3xl bg-taupe-800" aria-busy={loading}>
        <div class="flex items-start justify-between gap-2 p-4 pb-0">
            <div>
                {#if loading}
                    <div class="flex h-8 items-center"><div class="h-6 w-20 skeleton"></div></div>
                {:else}
                    <p class="text-2xl font-semibold text-taupe-50 tabular-nums">{(summary?.requests ?? 0).toLocaleString()}</p>
                {/if}
                <p class="text-xs text-taupe-400">requests in {WINDOW_DAYS} days</p>
            </div>
            <Button
                size="icon"
                variant="ghost"
                class="-mt-1 -mr-1"
                disabled={loading || refreshing}
                tooltip="Refresh"
                tooltipPlacement="left"
                onclick={refresh}
            >
                <SolarRefresh class={refreshing ? "animate-spin" : ""} />
            </Button>
        </div>
        {#if loading ? hadRecentTraffic : dailyData && summary?.requests}
            <div class="h-24">
                {#if dailyData}
                    <AreaChart
                        data={dailyData}
                        x="date"
                        y="count"
                        axis={false}
                        grid={false}
                        padding={{ top: 12, bottom: 0, left: 0, right: 0 }}
                        series={[{ key: "count", label: "Requests", color: "var(--color-sky-500)" }]}
                        props={{
                            area: { curve: curveMonotoneX, fillOpacity: 0.2, line: { curve: curveMonotoneX, strokeWidth: 2 } },
                            tooltip: { header: { format: shortDate } },
                        }}
                    />
                {/if}
            </div>
        {/if}
        <dl class="grid grid-cols-3 gap-3 p-4">
            {#if loading}
                {#each { length: 3 }, i (i)}
                    <div class="flex h-9 flex-col justify-center gap-2">
                        <div class="h-3 w-12 skeleton"></div>
                        <div class="h-3.5 w-14 skeleton"></div>
                    </div>
                {/each}
            {:else}
                {@render stat("Failed", `${Math.round((summary?.errorRate ?? 0) * 100)}%`, summary?.errors ? TONE_TEXT.red : "")}
                {@render stat("Typical speed", `${summary?.p50DurationMs ?? 0} ms`)}
                {@render stat("Slowest 5%", `${summary?.p95DurationMs ?? 0} ms`)}
            {/if}
        </dl>
    </section>

    {#if !loading}
        <section class="flex flex-col gap-2">
            <div class="flex items-baseline justify-between gap-2 text-sm">
                <h3 class="font-medium text-taupe-100">Rate limit</h3>
                <span class="text-xs text-taupe-400 tabular-nums">
                    {#if usedPercent !== null}
                        {summary?.windowRequests.toLocaleString()} of {summary?.rateLimitMax?.toLocaleString()} used
                    {:else if summary?.rateLimitMax}
                        {summary.rateLimitMax.toLocaleString()} per {windowLabel}
                    {:else}
                        None
                    {/if}
                </span>
            </div>
            {#if usedPercent !== null}
                <div class="h-2 overflow-hidden rounded-full bg-taupe-800">
                    <div class="h-full rounded-full transition-[width] duration-300 {meterColor}" style:width="{usedPercent}%"></div>
                </div>
                {#if resetLabel}
                    <Tooltip title={resetTooltip} placement="bottom">
                        <span class="text-xs text-taupe-400 first-letter:uppercase">{resetLabel}</span>
                    </Tooltip>
                {/if}
            {/if}
        </section>

        {#if statuses?.length && statusTotal}
            <section class="flex flex-col gap-2">
                <h3 class="text-sm font-medium text-taupe-100">Responses</h3>
                <div class="flex h-2 gap-0.5 overflow-hidden rounded-full" aria-hidden="true">
                    {#each statuses as status (status.statusClass)}
                        <div class="min-w-1" style:flex="{status.count} 0 0" style:background-color={statusColor(status.statusClass)}></div>
                    {/each}
                </div>
                <ul class="flex flex-wrap gap-x-4 gap-y-1 text-xs text-taupe-400">
                    {#each statuses as status (status.statusClass)}
                        <li class="flex items-center gap-1.5 tabular-nums" data-tip="{status.count.toLocaleString()} requests">
                            <span class="size-2 rounded-full" style:background-color={statusColor(status.statusClass)}></span>
                            <span class="font-medium text-taupe-200">{status.statusClass}</span>
                            {share(status.count)}
                        </li>
                    {/each}
                </ul>
            </section>
        {/if}

        {#if endpoints?.length}
            <section class="flex flex-col gap-2">
                <h3 class="text-sm font-medium text-taupe-100">Top endpoints</h3>
                <ol class="flex flex-col gap-1">
                    {#each endpoints as endpoint (`${endpoint.method} ${endpoint.path}`)}
                        <li class="relative isolate flex h-8 items-center gap-2 overflow-clip rounded-xl px-2.5 text-xs">
                            <span
                                class="absolute inset-y-0 left-0 -z-10 rounded-xl bg-sky-500/20"
                                style:width="{(endpoint.count / topCount) * 100}%"
                                aria-hidden="true"
                            ></span>
                            <span class="shrink-0 font-mono font-medium text-taupe-400">{endpoint.method}</span>
                            <span class="min-w-0 flex-1 truncate font-mono text-taupe-100" data-tip={endpoint.path}>{endpoint.path}</span>
                            <span class="shrink-0 font-medium text-taupe-200 tabular-nums">{endpoint.count.toLocaleString()}</span>
                        </li>
                    {/each}
                </ol>
            </section>
        {/if}

        <section class="flex flex-col gap-2 text-sm">
            <div class="flex items-center justify-between gap-2">
                <h3 class="font-medium text-taupe-100">Last used</h3>
                <Tooltip title={formatDateTime(summary?.lastRequest)} disabled={!summary?.lastRequest} placement="top">
                    <span class="text-xs text-taupe-400">{lastUsedLabel}</span>
                </Tooltip>
            </div>
            {#if level}
                <div class="flex items-center justify-between gap-2">
                    <h3 class="font-medium text-taupe-100">Access</h3>
                    <Tooltip title={includedLabel} disabled={!includedLabel} placement="top">
                        <Badge variant={SCOPE_LABELS[level].variant} icon={SCOPE_LABELS[level].icon} content={SCOPE_LABELS[level].label} />
                    </Tooltip>
                </div>
            {/if}
        </section>
    {:else}
        {#each [["h-2 rounded-full", 1], ["h-2 rounded-full", 1], ["h-8 rounded-xl", hadRecentTraffic ? 5 : 0]] as [shape, rows], i (i)}
            {#if rows}
                <div class="flex flex-col gap-2" aria-hidden="true">
                    <div class="flex h-5 items-center"><div class="h-3.5 w-20 skeleton"></div></div>
                    {#each { length: Number(rows) }, row (row)}<div class="skeleton {shape}"></div>{/each}
                </div>
            {/if}
        {/each}
    {/if}
</div>
