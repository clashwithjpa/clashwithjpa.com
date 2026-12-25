<script lang="ts">
    import Icon from "#lib/components/ui/Icon.svelte";

    let { icon, value, label, loading = false }: { icon: string; value: string; label: string; loading?: boolean } = $props();
</script>

<div class="flex min-w-0 items-center gap-2.5">
    {#if loading}
        <div class="size-8 shrink-0 skeleton rounded-lg"></div>
    {:else if icon.startsWith("http")}
        <img src={icon} alt="" class="size-8 shrink-0 object-contain" loading="lazy" onerror={(e) => e.currentTarget.classList.add("invisible")} />
    {:else}
        <Icon name={icon} class="size-8 bg-contain bg-center" />
    {/if}
    <div class="flex min-w-0 flex-col">
        <dd class="flex h-5 items-center text-sm font-semibold text-taupe-50 tabular-nums">
            {#if loading}<span class="h-3.5 w-16 skeleton"></span>{:else}<span class="truncate">{value}</span>{/if}
        </dd>
        <dt class="order-1 truncate text-xs text-taupe-400">{label}</dt>
    </div>
</div>
