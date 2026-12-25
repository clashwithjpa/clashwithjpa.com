<script lang="ts" generics="T extends string">
    import { cn } from "#lib/utils.js";
    import { SegmentGroup } from "@ark-ui/svelte/segment-group";
    import type { Component } from "svelte";

    let {
        options,
        value = $bindable(),
        label,
        class: className = "",
    }: {
        options: { key: T; label: string; icon?: Component; count?: number }[];
        value: T;
        label: string;
        class?: string;
    } = $props();
</script>

<SegmentGroup.Root
    {value}
    onValueChange={(details) => (value = details.value as T)}
    orientation="horizontal"
    aria-label={label}
    class={cn("relative isolate flex h-10 w-full scrollbar-none overflow-x-auto rounded-2xl bg-taupe-800 p-1", className)}
>
    <SegmentGroup.Indicator
        class="-z-10 h-(--height) w-(--width) rounded-xl bg-taupe-700 shadow-sm shadow-black/20 transition-[left,top,width,height]! duration-300! ease-smooth! motion-reduce:transition-none!"
    />
    {#each options as option (option.key)}
        <SegmentGroup.Item
            value={option.key}
            class="flex min-w-fit flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-xl px-3 text-sm font-medium text-taupe-400 transition-colors duration-200 select-none hover:text-taupe-100 active:text-taupe-50 data-focus-visible:ring-2 data-focus-visible:ring-taupe-400/70 data-[state=checked]:text-taupe-50"
        >
            {#if option.icon}
                <option.icon class="size-4.5 shrink-0" />
            {/if}
            <SegmentGroup.ItemText class="whitespace-nowrap">{option.label}</SegmentGroup.ItemText>
            {#if option.count !== undefined}
                <span class="text-xs text-taupe-500 tabular-nums">{option.count}</span>
            {/if}
            <SegmentGroup.ItemHiddenInput />
        </SegmentGroup.Item>
    {/each}
</SegmentGroup.Root>
