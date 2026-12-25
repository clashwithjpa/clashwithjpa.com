<script lang="ts" generics="T extends string">
    import { cn } from "#lib/utils.js";
    import { Menu } from "@ark-ui/svelte/menu";
    import { Portal } from "@ark-ui/svelte/portal";
    import type { Component } from "svelte";
    import SolarMenuDots from "~icons/solar/menu-dots-bold-duotone";
    import { OPTION, POPUP, type Placement } from "./popup";
    import { tapAway } from "./tapAway";

    let {
        items,
        onSelect,
        label,
        placement = "bottom-end",
        class: className = "",
    }: {
        items: { value: T; label: string; icon?: Component; tone?: "danger"; disabled?: boolean }[];
        onSelect: (value: T) => void;
        label: string;
        placement?: Placement;
        class?: string;
    } = $props();

    let open = $state(false);
    const away = tapAway(() => (open = false));
</script>

<Menu.Root bind:open onSelect={(details) => onSelect(details.value as T)} positioning={{ placement, gutter: 6 }} lazyMount unmountOnExit>
    <Menu.Trigger
        aria-label={label}
        class={cn(
            "tap grid size-9 shrink-0 place-items-center rounded-xl text-taupe-400 outline-none hover:bg-taupe-800 hover:text-taupe-50 focus-visible:ring-2 focus-visible:ring-taupe-400/70 data-[state=open]:bg-taupe-800 data-[state=open]:text-taupe-50",
            className,
        )}
    >
        <SolarMenuDots class="size-5" />
    </Menu.Trigger>
    <Portal>
        <Menu.Positioner>
            <Menu.Content class={cn(POPUP, "z-9999 min-w-44 p-1.5")} {@attach away}>
                {#each items as item (item.value)}
                    <Menu.Item
                        value={item.value}
                        disabled={item.disabled}
                        class={cn(OPTION, item.tone === "danger" && "text-red-400 data-highlighted:bg-red-500/20 data-highlighted:text-red-400")}
                    >
                        {#if item.icon}<item.icon class="size-4.5 shrink-0" />{/if}
                        {item.label}
                    </Menu.Item>
                {/each}
            </Menu.Content>
        </Menu.Positioner>
    </Portal>
</Menu.Root>
