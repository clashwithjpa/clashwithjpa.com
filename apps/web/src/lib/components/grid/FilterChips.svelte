<script lang="ts">
    import { dragToScroll } from "#lib/utils/dragToScroll.js";
    import { edgeFade } from "#lib/utils/edgeFade.js";
    import type { Snippet } from "svelte";

    let { label, children }: { label: string; children: Snippet } = $props();

    // Opening the side panel narrows the row, which could hide the filter that's on.
    function keepActiveInView(node: HTMLElement) {
        const observer = new ResizeObserver(() => {
            const active = node.querySelector("[aria-pressed='true']")?.getBoundingClientRect();
            if (!active) return;
            const view = node.getBoundingClientRect();
            const room = 32;
            if (active.right + room > view.right) node.scrollLeft += active.right + room - view.right;
            else if (active.left - room < view.left) node.scrollLeft += active.left - room - view.left;
        });
        observer.observe(node);
        return () => observer.disconnect();
    }
</script>

<div
    {@attach dragToScroll}
    {@attach edgeFade}
    {@attach keepActiveInView}
    role="group"
    aria-label={label}
    class="edge-fade -m-1 flex scrollbar-none items-center gap-1.5 overflow-x-auto p-1 select-none"
>
    {@render children()}
</div>
