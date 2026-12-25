<script lang="ts">
    import { cn } from "#lib/utils.js";
    import type { Snippet } from "svelte";

    let {
        title,
        subtitle,
        subtitleLoading = false,
        actions,
        inline = false,
        class: className = "",
    }: {
        title: string;
        subtitle?: string | Snippet;
        subtitleLoading?: boolean;
        actions?: Snippet;
        inline?: boolean;
        class?: string;
    } = $props();
</script>

<header class={cn("@container", className)}>
    <div
        class={[
            "flex flex-col gap-3",
            inline
                ? "@xl:flex-row @xl:items-center @xl:justify-between @xl:gap-6"
                : "@4xl:flex-row @4xl:items-center @4xl:justify-between @4xl:gap-6",
        ]}
    >
        <div class={["min-w-0", !inline && "@4xl:shrink-0"]}>
            <h1 class="truncate text-2xl font-semibold tracking-tight">{title}</h1>
            {#if subtitleLoading}
                <p class="flex h-5 items-center"><span class="h-3 w-36 skeleton"></span></p>
            {:else if typeof subtitle === "string"}
                <p class="text-sm text-taupe-400">{subtitle}</p>
            {:else if subtitle}
                <p class="text-sm text-taupe-400">{@render subtitle()}</p>
            {/if}
        </div>
        {#if actions}
            <div class={["flex min-w-0 flex-wrap items-center gap-2", inline ? "@xl:shrink-0 @xl:flex-nowrap" : "@4xl:flex-1 @4xl:justify-end"]}>
                {@render actions()}
            </div>
        {/if}
    </div>
</header>
