<script lang="ts">
    import Button from "#lib/components/ui/Button.svelte";
    import type { Snippet } from "svelte";
    import SolarCheckCircle from "~icons/solar/check-circle-bold-duotone";
    import SolarEye from "~icons/solar/eye-bold-duotone";
    import SolarEyeClosed from "~icons/solar/eye-closed-bold-duotone";

    let {
        hidden,
        noun,
        disabled,
        onKeep,
        onHide,
        onRestore,
        children,
    }: {
        hidden: boolean;
        noun: "post" | "comment";
        disabled: boolean;
        onKeep: () => void;
        onHide: () => void;
        onRestore: () => void;
        children?: Snippet;
    } = $props();
</script>

<div class="@container">
    <div class="flex flex-wrap gap-2 @max-[299px]:gap-1">
        {#if hidden}
            <Button size="sm" variant="success" {disabled} onclick={onRestore} aria-label="Restore {noun}" tooltip="Members can see it again">
                <SolarEye class="size-4" /><span>Restore<span class="@max-[559px]:sr-only">&nbsp;{noun}</span></span>
            </Button>
        {:else}
            <Button
                size="sm"
                variant="success"
                {disabled}
                onclick={onKeep}
                aria-label="Keep {noun}"
                tooltip="It's fine. Clears the reports and leaves it up"
            >
                <SolarCheckCircle class="size-4" /><span>Keep<span class="@max-[559px]:sr-only">&nbsp;{noun}</span></span>
            </Button>
            <Button size="sm" variant="danger" {disabled} onclick={onHide} aria-label="Hide {noun}" tooltip="Members can't see it anymore">
                <SolarEyeClosed class="size-4" /><span>Hide<span class="@max-[559px]:sr-only">&nbsp;{noun}</span></span>
            </Button>
        {/if}
        {#if children}<div class="ml-auto flex gap-2 @max-[299px]:gap-1">{@render children()}</div>{/if}
    </div>
</div>
