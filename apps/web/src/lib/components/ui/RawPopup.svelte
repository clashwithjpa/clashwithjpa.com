<script lang="ts">
    import { cn } from "#lib/utils.js";
    import { overlayScrollbar } from "#lib/utils/overlayScrollbar.js";
    import { Popover } from "@ark-ui/svelte/popover";
    import { Portal } from "@ark-ui/svelte/portal";
    import type { Snippet } from "svelte";
    import { POPUP, usePopupLayer, type Placement } from "./popup";
    import { tapAway } from "./tapAway";

    let {
        trigger,
        children,
        placement = "bottom",
        open = $bindable(false),
        class: className = "",
        contentClass = "",
        maxWidth = "max-w-96",
        label,
    }: {
        trigger: Snippet;
        children: Snippet;
        placement?: Placement;
        open?: boolean;
        class?: string;
        contentClass?: string;
        maxWidth?: string;
        label?: string;
    } = $props();

    const popup = usePopupLayer();
    const away = tapAway(() => (open = false));
</script>

<Popover.Root bind:open positioning={{ placement, gutter: 8, ...popup.positioning }} autoFocus={false} lazyMount unmountOnExit skipAnimationOnMount>
    <Popover.Trigger class={cn("tap rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-taupe-400/70", className)} aria-label={label}>
        {@render trigger()}
    </Popover.Trigger>

    <!-- Cells mount before the table binds its scroll element. -->
    {#key popup.container}
        <Portal container={popup.container}>
            <Popover.Positioner>
                <Popover.Content
                    class={cn(
                        POPUP,
                        "flex max-h-[calc(var(--available-height)-1rem)] flex-col overflow-x-hidden overflow-y-auto overscroll-contain p-4",
                        maxWidth,
                        popup.layer,
                        contentClass,
                    )}
                    {@attach away}
                    {@attach overlayScrollbar}
                >
                    {@render children()}
                </Popover.Content>
            </Popover.Positioner>
        </Portal>
    {/key}
</Popover.Root>
