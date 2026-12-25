<script lang="ts">
    import { cn } from "#lib/utils.js";
    import type { HTMLInputAttributes } from "svelte/elements";
    import { prefersReducedMotion } from "svelte/motion";
    import { scale } from "svelte/transition";
    import SolarClose from "~icons/solar/close-linear";
    import { FIELD, FIELD_BUTTON } from "./field";

    let {
        ref = $bindable(null),
        value = $bindable(),
        class: className,
        ...rest
    }: Omit<HTMLInputAttributes, "value" | "type"> & { ref?: HTMLElement | null; value?: string } = $props();

    function clear() {
        const input = ref as HTMLInputElement | null;
        if (!input) return;
        input.value = "";
        // Pages that search from `oninput` have to hear about it too.
        input.dispatchEvent(new Event("input", { bubbles: true }));
        input.focus();
    }
</script>

<div class={cn("relative flex w-full items-center", className)}>
    <input bind:this={ref} type="search" bind:value class={cn(FIELD, "pr-11 pl-4 [&::-webkit-search-cancel-button]:appearance-none")} {...rest} />
    {#if value && !rest.disabled}
        <div class="absolute right-1" transition:scale={{ start: 0.6, duration: prefersReducedMotion.current ? 0 : 150 }}>
            <button type="button" class={FIELD_BUTTON} aria-label="Clear search" onclick={clear}><SolarClose class="size-4" /></button>
        </div>
    {/if}
</div>
