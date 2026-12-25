<script lang="ts">
    import { cn } from "#lib/utils.js";
    import type { Component } from "svelte";
    import SolarCheck from "~icons/solar/check-linear";
    import Icon from "./Icon.svelte";
    import { TONE, TONE_HOVER, type Tone } from "./tones";

    let props: {
        icon?: Component | string;
        content?: string;
        variant?: Tone | "yellow" | "checkbox";
        size?: "base" | "button";
        checked?: boolean;
        class?: string;
        iconSize?: string;
        onclick?: (e: MouseEvent) => void;
    } = $props();

    const sizes = {
        base: "px-2 py-0.5",
        button: "px-2.5 py-1",
    };

    const colors = { ...TONE, yellow: "rounded border px-1.5 border-yellow-700/50 bg-yellow-900 text-yellow-200" };
    const hoverColors = { ...TONE_HOVER, yellow: "hover:bg-yellow-700 hover:text-yellow-50" };

    let variantClass = $derived(props.variant === "checkbox" ? (props.checked ? colors.green : colors.ghost) : colors[props.variant ?? "blue"]);

    let hoverClass = $derived(
        props.variant === "checkbox" ? (props.checked ? hoverColors.green : hoverColors.ghost) : hoverColors[props.variant ?? "blue"],
    );

    let iconSize = $derived(props.iconSize ?? "size-3");
    let isClickable = $derived(!!props.onclick);

    let baseClass = $derived(
        cn("flex w-fit shrink-0 items-center justify-center gap-1 rounded-lg", sizes[props.size ?? "base"], variantClass, props.class),
    );
</script>

{#snippet inner()}
    {#if props.variant === "checkbox"}
        <span
            class="grid size-3.5 shrink-0 place-items-center rounded-sm transition-colors duration-200 {props.checked
                ? 'bg-emerald-400'
                : 'bg-taupe-700'}"
        >
            <SolarCheck
                stroke-width="3"
                class="size-3 text-taupe-950 transition-all duration-200 {props.checked ? 'scale-100 opacity-100' : 'scale-50 opacity-0'}"
            />
        </span>
    {:else if props.icon}
        {#if typeof props.icon === "string"}
            {#if props.icon.includes("http")}
                <div class="{iconSize} shrink-0 bg-cover bg-center" style="background-image: url({props.icon})"></div>
            {:else}
                <Icon name={props.icon} class={iconSize} />
            {/if}
        {:else}
            <props.icon class={iconSize} />
        {/if}
    {/if}
    {#if props.content}
        <span class="truncate font-rubik text-xs select-none">{props.content}</span>
    {/if}
{/snippet}

{#if isClickable}
    <button type="button" onclick={props.onclick} class={cn(baseClass, "tap", hoverClass)}>
        {@render inner()}
    </button>
{:else}
    <div class={baseClass}>
        {@render inner()}
    </div>
{/if}
