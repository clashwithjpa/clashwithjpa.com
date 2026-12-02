<script lang="ts">
    import { cn } from "#lib/utils.js";
    import { Popover } from "@ark-ui/svelte/popover";
    import { Portal } from "@ark-ui/svelte/portal";
    import { getContext, type Snippet } from "svelte";
    import OverlayScrollbar from "./OverlayScrollbar.svelte";
    import { getPopupHost } from "./popupHost";

    let {
        trigger,
        children,
        placement = "bottom",
        open = $bindable(false),
        class: className = "",
        contentClass = "",
        maxWidth = "max-w-96",
        onOpenChange,
    }: {
        trigger: Snippet;
        children: Snippet;
        placement?:
            | "top"
            | "top-start"
            | "top-end"
            | "bottom"
            | "bottom-start"
            | "bottom-end"
            | "left"
            | "left-start"
            | "left-end"
            | "right"
            | "right-start"
            | "right-end";
        open?: boolean;
        class?: string;
        contentClass?: string;
        maxWidth?: string;
        onOpenChange?: (details: Popover.OpenChangeDetails) => void;
    } = $props();

    const renderInline = getContext<boolean>("render-inline") ?? false;
    const host = getPopupHost();

    let content = $state<HTMLElement | null>(null);
</script>

<Popover.Root
    bind:open
    {onOpenChange}
    positioning={{
        placement,
        offset: { mainAxis: 16, crossAxis: 0 },
        // Inside a host the popup scrolls natively with its anchor, so skip the
        // scroll-driven repositioning that would pin it in view.
        ...(host
            ? {
                  boundary: () => host.boundary() ?? document.documentElement,
                  listeners: { ancestorScroll: false, ancestorResize: true, elementResize: true, layoutShift: true },
              }
            : {}),
    }}
    closeOnInteractOutside={true}
    autoFocus={false}
    immediate={true}
    unmountOnExit={true}
    skipAnimationOnMount={true}
>
    <Popover.Trigger class={cn("cursor-pointer border-none bg-transparent outline-none", className)}>
        {@render trigger()}
    </Popover.Trigger>

    <!-- Cells mount before the table binds its scroll element; remount once it exists. -->
    {#key host?.container()}
        <Portal disabled={renderInline} container={host?.container() ?? undefined}>
            <!-- In a host it stays at the default stacking level, below sticky table headers. -->
            <Popover.Positioner class={cn(host ? "" : renderInline ? "z-9999" : "z-60")}>
                <Popover.Content
                    bind:ref={content}
                    class={cn(
                        "transition-all duration-200 outline-none data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=closed]:zoom-out-95 data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:zoom-in-95",
                        "flex max-h-[calc(var(--available-height)-1rem)] flex-col overflow-x-hidden overflow-y-auto rounded-lg border-2 border-stone-700/50 bg-stone-900 p-4 shadow-2xl",
                        maxWidth,
                        contentClass,
                    )}
                >
                    {@render children()}
                </Popover.Content>
                <!-- Outside Content, so it needs its own fade to match Content's exit -->
                <div class={cn("transition-opacity duration-200", !open && "opacity-0")} inert={!open}>
                    <OverlayScrollbar viewport={content} />
                </div>
            </Popover.Positioner>
        </Portal>
    {/key}
</Popover.Root>
