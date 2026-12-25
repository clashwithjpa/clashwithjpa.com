<script lang="ts">
    import { cn } from "#lib/utils.js";
    import type { Snippet } from "svelte";
    import type { Attachment } from "svelte/attachments";
    import { cubicOut } from "svelte/easing";
    import { fade, slide } from "svelte/transition";
    import { dock } from "./dock.svelte";

    let { children, class: className = "", label }: { children: Snippet; class?: string; label: string } = $props();

    // Not an effect: those pause while the bar slides out, and the island would hang there.
    const carryDock: Attachment<HTMLElement> = (node) => {
        let height = 0;
        const follow = (next: number) => {
            dock.raise(next - height);
            height = next;
        };
        const observer = new ResizeObserver(([entry]) => follow(entry!.borderBoxSize[0]!.blockSize));
        observer.observe(node);
        return () => {
            observer.disconnect();
            follow(0);
        };
    };
</script>

<div class="relative z-10 shrink-0">
    <div class="pointer-events-none absolute inset-x-0 bottom-full h-8 overflow-clip" transition:fade={{ duration: 160 }} aria-hidden="true">
        <div class="size-full rounded-b-3xl shadow-[0_0_0_2rem] shadow-taupe-900 lg:rounded-b-4xl"></div>
    </div>
    <div class="bg-taupe-900" {@attach carryDock} transition:slide={{ duration: 240, easing: cubicOut }}>
        <div class={cn("flex min-h-14 flex-wrap items-center gap-2 px-4 py-2", className)} role="toolbar" aria-label={label}>
            {@render children()}
        </div>
    </div>
</div>
