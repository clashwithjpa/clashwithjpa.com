<script lang="ts">
    import { cn } from "#lib/utils.js";

    // Mirrors SessionCard and ApiKeyCard row for row, so the swap to real content doesn't shift.
    let { variant, class: className = "" }: { variant: "session" | "sessionCompact" | "apiKey"; class?: string } = $props();
</script>

{#if variant === "apiKey"}
    <div class={cn("flex h-full min-w-0 flex-col gap-4 rounded-3xl bg-taupe-900 p-5", className)} aria-hidden="true">
        <div class="flex items-start justify-between gap-3">
            <div class="flex min-w-0 flex-1 flex-col">
                <div class="flex h-6 items-center"><div class="h-4 w-3/5 skeleton"></div></div>
                <div class="flex h-4 items-center"><div class="h-3 w-4/5 skeleton"></div></div>
            </div>
            <div class="h-5 w-14 shrink-0 skeleton rounded-lg"></div>
        </div>
        <div class="flex gap-1.5">
            <div class="h-5 w-20 skeleton rounded-lg"></div>
            <div class="h-5 w-16 skeleton rounded-lg"></div>
        </div>
        <div class="grid grid-cols-2 gap-x-4 gap-y-3">
            {#each [16, 12, 24, 20] as width, i (i)}
                <div class="flex flex-col">
                    <div class="flex h-4 items-center"><div class="h-3 w-14 skeleton"></div></div>
                    <div class="flex h-5 items-center"><div class="h-3.5 skeleton" style:width="{width * 0.25}rem"></div></div>
                </div>
            {/each}
        </div>
        <div class="mt-auto flex gap-2">
            <div class="h-10 flex-1 skeleton rounded-2xl"></div>
            <div class="h-10 w-10.5 skeleton rounded-2xl"></div>
        </div>
    </div>
{:else}
    <div
        class={cn(
            "flex items-center gap-3",
            variant === "session" ? "h-full rounded-3xl bg-taupe-900 p-4" : "rounded-2xl bg-taupe-800 p-3",
            className,
        )}
        aria-hidden="true"
    >
        <div class="size-10 shrink-0 skeleton rounded-2xl"></div>
        <div class="flex min-w-0 flex-1 flex-col">
            <div class="flex h-6 items-center"><div class="h-4 w-36 max-w-full skeleton"></div></div>
            <div class="flex h-4 items-center"><div class="h-3 w-44 max-w-full skeleton"></div></div>
            <div class="flex h-4 items-center"><div class="h-3 w-52 max-w-full skeleton"></div></div>
        </div>
        <div class="size-9 shrink-0 skeleton rounded-xl"></div>
    </div>
{/if}
