<script lang="ts">
    import { TONE, TONE_HOVER, TONE_TEXT, type Tone } from "#lib/components/ui/tones.js";
    import { cn } from "#lib/utils.js";
    import type { Component } from "svelte";

    let {
        label,
        count,
        extra = 0,
        icon,
        image,
        tone = "ghost",
        active = false,
        disabled = false,
        onclick,
        class: className = "",
    }: {
        label: string;
        count?: string | number;
        extra?: number;
        icon?: Component<{ class?: string }>;
        image?: string | null;
        tone?: Tone;
        active?: boolean;
        disabled?: boolean;
        onclick: () => void;
        class?: string;
    } = $props();
</script>

<button
    type="button"
    aria-pressed={active}
    {disabled}
    {onclick}
    class={cn(
        "tap flex h-8 shrink-0 items-center gap-1.5 rounded-xl px-2.5 text-xs font-medium whitespace-nowrap outline-none focus-visible:ring-2 focus-visible:ring-taupe-400/70 disabled:pointer-events-none disabled:opacity-40",
        active ? [TONE[tone], TONE_HOVER[tone]] : "bg-taupe-900 text-taupe-300 hover:bg-taupe-800 hover:text-taupe-50",
        active && tone === "ghost" && "bg-taupe-700 text-taupe-50",
        className,
    )}
>
    {#if image}
        <img src={image} alt="" class="size-5 shrink-0 object-contain" />
    {:else if icon}
        {const ChipIcon = $derived(icon)}
        <ChipIcon class={cn("size-4 shrink-0", !active && TONE_TEXT[tone])} />
    {/if}
    {label}
    {#if count !== undefined}
        <span class={cn("tabular-nums", active ? "opacity-70" : image && tone !== "ghost" ? TONE_TEXT[tone] : "text-taupe-500")}>{count}</span>
    {/if}
    {#if extra > 0}
        <span class={cn("tabular-nums", TONE_TEXT.amber)}>+{extra} extra</span>
    {/if}
</button>
