<script lang="ts">
    import { cn } from "#lib/utils.js";
    import { Portal } from "@ark-ui/svelte/portal";
    import { Tooltip } from "@ark-ui/svelte/tooltip";
    import type { Snippet } from "svelte";
    import type { HTMLAttributes } from "svelte/elements";
    import { TOOLTIP, type Placement } from "./popup";

    let {
        children,
        trigger,
        class: className = "",
        disabled = false,
        title = "",
        placement = "left",
    }: {
        children?: Snippet;
        trigger?: Snippet<[HTMLAttributes<HTMLElement>]>;
        class?: string;
        disabled?: boolean;
        title?: string;
        placement?: Placement;
    } = $props();
</script>

<Tooltip.Root openDelay={300} closeDelay={0} {disabled} closeOnPointerDown positioning={{ placement, gutter: 8 }} lazyMount unmountOnExit>
    <Tooltip.Trigger>
        {#snippet asChild(props)}
            {const attrs = $derived(props() as HTMLAttributes<HTMLElement>)}
            {#if trigger}
                {@render trigger(attrs)}
            {:else}
                <span
                    {...attrs}
                    role="presentation"
                    class={cn("inline-flex", className)}
                    onfocusin={attrs.onfocus as never}
                    onfocusout={attrs.onblur as never}
                >
                    {@render children?.()}
                </span>
            {/if}
        {/snippet}
    </Tooltip.Trigger>
    {#if title && !disabled}
        <Portal>
            <!-- Ark copies the content's z-index onto the positioner when it opens, so the z-* class lives on the content. -->
            <Tooltip.Positioner>
                <Tooltip.Content class={TOOLTIP}>
                    {title}
                </Tooltip.Content>
            </Tooltip.Positioner>
        </Portal>
    {/if}
</Tooltip.Root>
