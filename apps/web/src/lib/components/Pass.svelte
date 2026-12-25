<script lang="ts">
    import { cn } from "#lib/utils.js";
    import type { Snippet } from "svelte";

    let { art, stub, class: className = "", children }: { art: Snippet; stub?: Snippet; class?: string; children: Snippet } = $props();
</script>

<div class={cn("flex min-w-0 flex-col overflow-clip rounded-3xl bg-taupe-900", className)}>
    <div class="relative h-36 shrink-0 *:[picture]:contents">
        {@render art()}
        <div class="absolute inset-x-0 top-0 -bottom-px bg-linear-to-b from-transparent from-30% to-taupe-900"></div>
    </div>
    <div class="relative -mt-14 flex min-w-0 flex-col gap-4 px-5 pb-5">{@render children()}</div>
    {#if stub}
        <div class="relative border-t-2 border-dashed border-taupe-950 p-5">
            <span class="absolute -top-2.5 -left-2.5 size-5 rounded-full bg-taupe-950"></span>
            <span class="absolute -top-2.5 -right-2.5 size-5 rounded-full bg-taupe-950"></span>
            {@render stub()}
        </div>
    {/if}
</div>
