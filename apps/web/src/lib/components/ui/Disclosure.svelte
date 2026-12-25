<script lang="ts">
    import { cn } from "#lib/utils.js";
    import { Collapsible } from "@ark-ui/svelte/collapsible";
    import type { Snippet } from "svelte";
    import SolarAltArrowDown from "~icons/solar/alt-arrow-down-linear";

    let { label, children, class: className = "" }: { label: Snippet; children: Snippet; class?: string } = $props();
</script>

<Collapsible.Root class={cn("rounded-2xl bg-taupe-800 text-sm", className)} lazyMount unmountOnExit>
    <Collapsible.Trigger
        class="tap group flex w-full items-center gap-2 rounded-2xl px-3.5 py-2 text-taupe-300 outline-none hover:bg-taupe-700 hover:text-taupe-50 focus-visible:ring-2 focus-visible:ring-taupe-400/70"
    >
        {@render label()}
        <SolarAltArrowDown class="ml-auto size-4 shrink-0 transition-transform duration-200 group-data-[state=open]:rotate-180" />
    </Collapsible.Trigger>
    <Collapsible.Content class="collapse-panel">
        <div class="px-3.5 pt-1.5 pb-3.5">{@render children()}</div>
    </Collapsible.Content>
</Collapsible.Root>
