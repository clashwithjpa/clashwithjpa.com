<script lang="ts">
    import { cn } from "#lib/utils.js";
    import type { Component, Snippet } from "svelte";
    import { TONE, type Tone } from "./tones";

    let {
        icon: Icon,
        title,
        text,
        tone = "ghost",
        compact = false,
        role,
        class: className = "",
        children,
    }: {
        icon: Component;
        title: string;
        text?: string;
        tone?: Tone;
        compact?: boolean;
        role?: "alert";
        class?: string;
        children?: Snippet;
    } = $props();
</script>

<div
    {role}
    class={cn("flex flex-1 animate-in flex-col items-center justify-center gap-4 text-center fade-in", compact ? "py-6" : "py-12", className)}
>
    <span class={cn("grid shrink-0 place-items-center", TONE[tone], compact ? "size-12 rounded-2xl" : "size-16 rounded-3xl")}>
        <Icon class={compact ? "size-6" : "size-8"} />
    </span>
    <div class="flex flex-col gap-1">
        <p class={cn("font-semibold text-balance text-taupe-50", compact && "text-sm")}>{title}</p>
        {#if text}<p class={cn("max-w-sm text-balance text-taupe-400", compact ? "text-xs" : "text-sm")}>{text}</p>{/if}
    </div>
    {#if children}
        <div class="flex flex-wrap justify-center gap-2">{@render children()}</div>
    {/if}
</div>
