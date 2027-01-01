<script lang="ts">
    import { cn } from "#lib/utils.js";
    import type { Snippet } from "svelte";

    let { count, min, children, class: className = "" }: { count: number; min: number; children: Snippet; class?: string } = $props();

    const GAP = 8;
    let width = $state(0);

    const columns = $derived.by(() => {
        const most = Math.max(1, Math.min(count, Math.floor((width + GAP) / (min + GAP))));
        const holes = (n: number) => (n - (count % n)) % n;
        let best = most;
        for (let n = most - 1; n > most / 2; n--) if (holes(n) < holes(best)) best = n;
        return best;
    });
</script>

<ul
    bind:clientWidth={width}
    class={cn("flex flex-wrap gap-2 *:min-w-0 *:grow *:basis-(--basis)", className)}
    style:--basis="calc({100 / columns}% - {GAP}px)"
>
    {@render children()}
</ul>
