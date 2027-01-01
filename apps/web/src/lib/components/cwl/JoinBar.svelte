<script lang="ts">
    import { cn } from "#lib/utils.js";

    let { joined, placed, class: className = "" }: { joined: number | null; placed: number; class?: string } = $props();
</script>

<div class={cn("h-1.5 overflow-hidden rounded-full bg-taupe-700", className)} aria-hidden="true">
    {#if joined && placed}
        <div class={cn("h-full rounded-full", joined < placed ? "bg-taupe-400" : "bg-emerald-500")} style:width="{(joined / placed) * 100}%"></div>
    {/if}
</div>
