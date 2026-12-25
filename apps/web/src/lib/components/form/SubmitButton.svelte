<script lang="ts">
    import Button from "#lib/components/ui/Button.svelte";
    import Spinner from "#lib/components/ui/Spinner.svelte";
    import { untrack, type Component, type Snippet } from "svelte";
    import type { SuperForm } from "sveltekit-superforms";

    let {
        form,
        icon,
        variant = "success",
        disabled = false,
        requireChanges = false,
        class: className = "",
        children,
    }: {
        // oxlint-disable-next-line typescript/no-explicit-any
        form: SuperForm<any>;
        icon?: Component;
        variant?: "success" | "primary" | "danger" | "warning";
        disabled?: boolean;
        requireChanges?: boolean;
        class?: string;
        children: Snippet;
    } = $props();

    const { submitting, tainted, isTainted, allErrors } = $derived(form);
    const unchanged = $derived(requireChanges && !isTainted($tainted));

    let saved = $state(false);
    let wasSubmitting = false;
    $effect(() => {
        const done = wasSubmitting && !$submitting;
        wasSubmitting = $submitting;
        if (!done || untrack(() => $allErrors.length)) return;
        saved = true;
        const timer = setTimeout(() => (saved = false), 1400);
        return () => clearTimeout(timer);
    });
</script>

<Button type="submit" {variant} disabled={disabled || $submitting || unchanged} class={className}>
    {#if $submitting}
        <Spinner class="size-4.5" />
    {:else if saved}
        <svg viewBox="0 0 16 16" fill="none" class="size-4.5" aria-hidden="true">
            <path
                d="M3.5 8.5 6.5 11.5 12.5 5"
                pathLength="1"
                stroke="currentColor"
                stroke-width="2"
                stroke-linecap="round"
                stroke-linejoin="round"
                class="[stroke-dasharray:1] motion-safe:animate-[draw_260ms_var(--ease-smooth)_both]"
            />
        </svg>
    {:else if icon}
        {const ButtonIcon = $derived(icon)}
        <ButtonIcon class="size-4.5" />
    {/if}
    {@render children()}
</Button>

<style>
    @keyframes -global-draw {
        from {
            stroke-dashoffset: 1;
        }
    }
</style>
