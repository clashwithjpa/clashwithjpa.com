<script lang="ts">
    import { cn } from "#lib/utils.js";
    import { overlayScrollbar } from "#lib/utils/overlayScrollbar.js";
    import type { Snippet } from "svelte";

    let {
        row,
        headerClass = "",
        class: className = "",
        busy = false,
        scroller = $bindable(),
        viewHeight = $bindable(0),
        scrollTop = $bindable(0),
        header,
        children,
    }: {
        row: string;
        headerClass?: string;
        class?: string;
        busy?: boolean;
        scroller?: HTMLElement;
        viewHeight?: number;
        scrollTop?: number;
        header: Snippet;
        children: Snippet;
    } = $props();
</script>

<div class="@container relative min-h-0 flex-1">
    <div class={cn("absolute inset-x-0 top-0 h-12 bg-taupe-900", headerClass)} aria-hidden="true"></div>
    <div
        bind:this={scroller}
        {@attach overlayScrollbar}
        bind:clientHeight={viewHeight}
        onscroll={() => (scrollTop = scroller?.scrollTop ?? 0)}
        aria-busy={busy}
        class={cn("relative size-full scroll-pt-12 overflow-y-auto [--bar-end:1rem]", className)}
    >
        <div class={cn("sticky top-0 z-10 bg-taupe-900", headerClass)} aria-hidden="true">
            <div class={cn(row, "h-12 border-0 py-0 text-xs font-medium text-taupe-300")}>{@render header()}</div>
        </div>
        {@render children()}
    </div>
</div>
