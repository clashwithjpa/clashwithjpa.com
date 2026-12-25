<script lang="ts">
    import Dock from "#lib/components/dock/Dock.svelte";
    import { dock } from "#lib/components/dock/dock.svelte.js";
    import { cn } from "#lib/utils.js";
    import { overlayScrollbar } from "#lib/utils/overlayScrollbar.js";
    import { Drawer } from "@ark-ui/svelte/drawer";
    import { Portal } from "@ark-ui/svelte/portal";
    import type { Snippet } from "svelte";
    import Sheet from "./Sheet.svelte";

    interface Props {
        open?: boolean;
        onClose?: () => void;
        title?: string;
        description?: string;
        lead?: Snippet;
        sub?: Snippet;
        children: Snippet;
        footer?: Snippet;
        class?: string;
        steady?: boolean;
        hushed?: boolean;
    }

    let {
        open = $bindable(false),
        onClose,
        title = "",
        description = "",
        lead,
        sub,
        children,
        footer,
        class: className = "",
        steady = false,
        hushed = false,
    }: Props = $props();

    const id = $props.id();
    $effect(() => {
        if (open) return dock.open(id);
    });

    let sheet = $state<HTMLElement | null>(null);
    let tallest = $state(0);
    $effect(() => {
        if (!steady || !sheet) return;
        const node = sheet;
        const observer = new ResizeObserver(() => (tallest = Math.max(tallest, node.offsetHeight)));
        observer.observe(node);
        return () => {
            observer.disconnect();
            tallest = 0;
        };
    });
</script>

<Drawer.Root bind:open onExitComplete={onClose} lazyMount unmountOnExit>
    <Portal>
        <!-- Same layer as the sheets, so a second backdrop covers the first drawer. It takes clicks itself, as Ark's block misses parts behind it that set `pointer-events-auto`. -->
        <Drawer.Backdrop
            class="pointer-events-auto fixed inset-0 z-9999 bg-taupe-950/60 duration-300 data-[state=closed]:pointer-events-none data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:animate-in data-[state=open]:fade-in-0"
        />
        <Drawer.Positioner class="fixed inset-0 z-9999 flex items-end justify-center">
            <Drawer.Content
                bind:ref={sheet as HTMLElement | null}
                style={tallest ? `--tallest: ${tallest}px` : undefined}
                class={cn(
                    "flex max-h-[calc(100dvh-6.25rem)] w-full max-w-2xl transform-none! flex-col outline-none",
                    // The sheet moves itself. This only keeps it mounted until it has sunk.
                    "data-[state=closed]:animate-[drawer-sink_480ms] motion-reduce:data-[state=closed]:animate-none",
                    "min-h-[min(var(--tallest,0px),100dvh-6.25rem)] origin-top transition-[scale,translate,min-height] duration-300 ease-smooth data-nested-drawer-open:min-h-(--drawer-frontmost-height) data-nested-drawer-open:-translate-y-3 data-nested-drawer-open:scale-93 motion-reduce:transition-none",
                    className,
                )}
            >
                <Sheet>
                    {#snippet above(risen: boolean)}<Dock surface={id} hushed={hushed || !risen} />{/snippet}
                    <Drawer.Grabber class="flex shrink-0 cursor-grab justify-center pt-3 pb-1 active:cursor-grabbing">
                        <Drawer.GrabberIndicator class="h-1 w-10 rounded-full bg-taupe-700" />
                    </Drawer.Grabber>
                    <!-- First, so it takes the opening focus instead of a field that opens the keyboard. -->
                    <Drawer.CloseTrigger class="sr-only">Close</Drawer.CloseTrigger>
                    <div class="flex shrink-0 items-center gap-3 px-5 pt-2" data-avatar-host>
                        {@render lead?.()}
                        <div class={cn("flex min-w-0 flex-1 flex-col", sub ? "gap-0.5" : "gap-1")}>
                            {#if title}
                                <Drawer.Title class={cn("text-lg font-semibold text-taupe-50", sub && "truncate leading-6")}>{title}</Drawer.Title>
                            {:else if lead}
                                <div class="flex h-6 items-center"><div class="h-4.5 w-32 skeleton"></div></div>
                            {/if}
                            {#if sub}
                                {@render sub()}
                            {:else if description}
                                <Drawer.Description class="text-sm text-taupe-300">{description}</Drawer.Description>
                            {/if}
                        </div>
                    </div>
                    <div
                        {@attach overlayScrollbar}
                        class="no-drag min-h-0 flex-1 overflow-x-hidden overflow-y-auto overscroll-contain px-5 pt-3 pb-5"
                    >
                        {@render children()}
                    </div>
                    {#if footer}
                        <div class="flex shrink-0 gap-2 px-5 pb-5 *:flex-1">{@render footer()}</div>
                    {/if}
                </Sheet>
            </Drawer.Content>
        </Drawer.Positioner>
    </Portal>
</Drawer.Root>

<style>
    @keyframes -global-drawer-sink {
        to {
            visibility: visible;
        }
    }
</style>
