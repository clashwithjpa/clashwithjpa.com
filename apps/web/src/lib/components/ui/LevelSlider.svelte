<script lang="ts">
    import { cn } from "#lib/utils.js";
    import { Slider } from "@ark-ui/svelte/slider";
    import type { Component, Snippet } from "svelte";
    import { TONE, type Tone } from "./tones";

    type Level = { value: string; label: string; icon: Component; variant: Tone };

    let {
        levels,
        value = $bindable(),
        label,
        disabled = false,
        name,
        trailing,
        class: className,
    }: {
        levels: Level[];
        value: string;
        label?: string;
        disabled?: boolean;
        name?: string;
        trailing?: Snippet<[string]>;
        class?: string;
    } = $props();

    const index = $derived(
        Math.max(
            0,
            levels.findIndex((l) => l.value === value),
        ),
    );

    const sliderValue = $derived([index]);

    const isSlidable = $derived(levels.length > 1);

    function select(next: number) {
        const level = levels[next];
        if (level) value = level.value;
    }
</script>

{#snippet rows()}
    {#each levels as level, i (level.value)}
        {const reached = $derived(i <= index)}
        <button
            type="button"
            {disabled}
            onclick={() => select(i)}
            class={cn(
                "relative flex h-10 cursor-pointer items-center gap-2.5 rounded-xl pr-3 text-left text-sm transition-colors duration-200 outline-none focus-visible:ring-2 focus-visible:ring-taupe-400/70 disabled:cursor-not-allowed disabled:opacity-50 pointer-coarse:h-11",
                isSlidable ? "pl-9" : "pl-2",
                i === index ? "font-semibold" : "font-medium not-disabled:hover:bg-taupe-700/70",
                reached ? "text-taupe-50" : "text-taupe-400",
            )}
        >
            <span
                class={cn(
                    "grid size-7 shrink-0 place-items-center rounded-lg transition-colors duration-200",
                    reached ? TONE[level.variant] : "bg-taupe-700/50 text-taupe-500",
                )}
            >
                <level.icon class="size-4" />
            </span>
            <span class="min-w-0 flex-1 truncate">{level.label}</span>
            {@render trailing?.(level.value)}
        </button>
    {/each}
{/snippet}

{#if isSlidable}
    <Slider.Root
        class={cn("flex flex-col gap-2", className)}
        orientation="vertical"
        thumbAlignment="center"
        min={0}
        max={levels.length - 1}
        step={1}
        value={sliderValue}
        {disabled}
        {name}
        onValueChange={(details) => select(details.value[0])}
        getAriaValueText={(details) => levels[details.value]?.label ?? String(details.value)}
    >
        {#if label}
            <Slider.Label class="text-sm font-medium text-taupe-200">{label}</Slider.Label>
        {/if}

        <div class="relative flex flex-col-reverse rounded-2xl bg-taupe-800 p-1">
            {@render rows()}

            <div class="absolute inset-y-6 left-3 z-10 w-4 pointer-coarse:inset-y-6.5">
                <Slider.Control class="size-full cursor-pointer data-disabled:cursor-not-allowed">
                    <Slider.Track class="mx-auto h-full w-1.5 rounded-full bg-taupe-700">
                        <Slider.Range class="w-full rounded-full bg-taupe-300 transition-[height] duration-250 ease-smooth" />
                    </Slider.Track>
                    <Slider.Thumb
                        index={0}
                        class="size-4 cursor-grab rounded-full bg-taupe-50 shadow-sm shadow-taupe-950/50 transition-[bottom,scale] duration-250 ease-smooth outline-none hover:scale-115 focus-visible:ring-4 focus-visible:ring-taupe-400/40 data-disabled:cursor-not-allowed data-dragging:scale-125 data-dragging:cursor-grabbing"
                    >
                        <Slider.HiddenInput />
                    </Slider.Thumb>
                </Slider.Control>
            </div>
        </div>
    </Slider.Root>
{:else}
    <div class={cn("flex flex-col gap-2", className)}>
        {#if label}
            <span class="text-sm font-medium text-taupe-200">{label}</span>
        {/if}
        <div class="relative flex flex-col-reverse rounded-2xl bg-taupe-800 p-1">
            {@render rows()}
        </div>
    </div>
{/if}
