<script lang="ts">
    import { cn } from "#lib/utils.js";
    import type { Snippet } from "svelte";

    let {
        title,
        subtitle,
        subtitleLoading = false,
        actions,
        class: className = "",
        children,
    }: {
        title: string;
        subtitle?: string | null;
        subtitleLoading?: boolean;
        actions?: Snippet;
        class?: string;
        children: Snippet;
    } = $props();
</script>

<section class={cn("flex min-w-0 flex-col gap-4 rounded-3xl bg-taupe-900 p-5", className)}>
    <header class="flex min-h-8 items-center justify-between gap-3">
        <div class="min-w-0">
            <h2 class="truncate text-base font-semibold text-taupe-50">{title}</h2>
            {#if subtitleLoading}
                <p class="flex h-4 items-center"><span class="h-3 w-32 skeleton"></span></p>
            {:else if subtitle}
                <p class="truncate text-xs text-taupe-400">{subtitle}</p>
            {/if}
        </div>
        {#if actions}
            <div class="flex shrink-0 items-center gap-2">{@render actions()}</div>
        {/if}
    </header>
    <div class="flex min-h-0 flex-1 flex-col">
        {@render children()}
    </div>
</section>
