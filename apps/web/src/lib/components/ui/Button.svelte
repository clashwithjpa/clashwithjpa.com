<script lang="ts">
    import { cn } from "#lib/utils.js";
    import type { Snippet } from "svelte";
    import type { HTMLAttributes } from "svelte/elements";
    import type { Placement } from "./popup";
    import { TONE, TONE_HOVER } from "./tones";
    import Tooltip from "./Tooltip.svelte";

    let {
        children,
        onclick,
        href = "",
        target = "",
        class: className = "",
        disabled = false,
        tooltip = "",
        tooltipPlacement = "top",
        variant = "base",
        size = "base",
        type = "button",
        ...restProps
    }: {
        children: Snippet;
        onclick?: (e: MouseEvent) => void;
        href?: string;
        target?: string;
        rel?: string;
        class?: string;
        disabled?: boolean;
        tooltip?: string;
        tooltipPlacement?: Placement;
        variant?: "primary" | "base" | "ghost" | "ghost-danger" | "success" | "danger" | "warning" | null;
        size?: "sm" | "base" | "lg" | "icon" | "";
        type?: string;
    } & HTMLAttributes<HTMLElement> = $props();

    const variantClasses = {
        primary: [TONE.orange, "font-semibold"],
        base: "bg-taupe-800 text-taupe-100",
        ghost: "text-taupe-300",
        "ghost-danger": "text-red-400",
        success: [TONE.green, "font-semibold"],
        danger: TONE.red,
        warning: TONE.amber,
    };
    const hoverClasses = {
        primary: TONE_HOVER.orange,
        base: "hover:bg-taupe-700 hover:text-taupe-50",
        ghost: "hover:bg-taupe-50/10 hover:text-taupe-50",
        "ghost-danger": "hover:bg-red-500/25",
        success: TONE_HOVER.green,
        danger: TONE_HOVER.red,
        warning: TONE_HOVER.amber,
    };

    const sizeClasses = {
        "": "",
        sm: "h-8 gap-1.5 rounded-xl px-3 text-xs",
        base: "h-10 gap-2 rounded-2xl px-4 text-sm",
        lg: "h-12 gap-2 rounded-2xl px-6 text-base",
        icon: "size-9 rounded-xl *:[svg]:size-4.5",
    };

    const buttonClass = $derived(
        cn(
            "tap outline-none focus-visible:ring-2 focus-visible:ring-taupe-400/70",
            variant && [
                "flex shrink-0 items-center justify-center font-medium whitespace-nowrap select-none disabled:opacity-50",
                variantClasses[variant],
                !disabled && hoverClasses[variant],
                sizeClasses[size],
            ],
            className,
        ),
    );
</script>

{#snippet button(triggerProps: HTMLAttributes<HTMLElement> = {})}
    <svelte:element
        this={href && !disabled ? "a" : "button"}
        {...triggerProps}
        type={href && !disabled ? undefined : type}
        {disabled}
        href={disabled ? undefined : href || undefined}
        target={target || undefined}
        aria-label={tooltip || undefined}
        {...restProps}
        class={buttonClass}
        onclick={(event: MouseEvent) => {
            (triggerProps.onclick as ((e: MouseEvent) => void) | undefined)?.(event);
            onclick?.(event);
        }}
    >
        {@render children()}
    </svelte:element>
{/snippet}

{#if tooltip}
    <Tooltip title={tooltip} placement={tooltipPlacement} trigger={button} />
{:else}
    {@render button()}
{/if}
