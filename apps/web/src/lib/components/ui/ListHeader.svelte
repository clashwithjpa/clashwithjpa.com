<script lang="ts">
    import { cn } from "#lib/utils.js";
    import type { Snippet } from "svelte";

    /** `row` is the grid the rows use. Expects to be first in a `rounded-3xl bg-taupe-900 p-1.5` card on the page's background. */
    let { row, class: className = "", children }: { row: string; class?: string; children: Snippet } = $props();
</script>

<!-- The page's own colour fills the corners, or rows would show through them while it's stuck. -->
<div class={cn("sticky top-0 z-10 -mx-1.5 -mt-1.5 mb-1.5 bg-taupe-950", className)} aria-hidden="true">
    <div class="rounded-t-3xl bg-taupe-900">
        <div class="rounded-t-3xl bg-taupe-800/50 px-1.5">
            <div class={cn(row, "h-11 py-0 text-xs font-medium text-taupe-300")}>{@render children()}</div>
        </div>
    </div>
</div>
