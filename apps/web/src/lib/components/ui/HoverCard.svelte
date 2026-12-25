<script lang="ts">
    import { cn } from "#lib/utils.js";
    import { HoverCard } from "@ark-ui/svelte/hover-card";
    import { Portal } from "@ark-ui/svelte/portal";
    import type { Snippet } from "svelte";
    import { POPUP, type Placement } from "./popup";

    let {
        trigger,
        children,
        placement = "top",
        class: className = "",
        contentClass = "",
        maxWidth = "max-w-72",
    }: {
        trigger: Snippet;
        children: Snippet<[close: () => void]>;
        placement?: Placement;
        class?: string;
        contentClass?: string;
        maxWidth?: string;
    } = $props();

    let open = $state(false);
</script>

<!-- No whitespace after the trigger, it's used mid-sentence. -->
<HoverCard.Root bind:open openDelay={200} closeDelay={100} positioning={{ placement, gutter: 8 }} lazyMount unmountOnExit>
    <HoverCard.Trigger class={cn("cursor-pointer rounded-md outline-none focus-visible:ring-2 focus-visible:ring-taupe-400/70", className)}>
        {@render trigger()}
    </HoverCard.Trigger><Portal>
        <HoverCard.Positioner>
            <HoverCard.Content class={cn(POPUP, "z-9999 p-4", maxWidth, contentClass)}>
                {@render children(() => (open = false))}
            </HoverCard.Content>
        </HoverCard.Positioner>
    </Portal>
</HoverCard.Root>
