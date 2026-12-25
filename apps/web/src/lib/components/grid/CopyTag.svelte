<script lang="ts">
    import { TONE_TEXT } from "#lib/components/ui/tones.js";
    import { cn } from "#lib/utils.js";
    import { Clipboard } from "@ark-ui/svelte/clipboard";
    import SolarCheck from "~icons/solar/check-linear";
    import SolarCopy from "~icons/solar/copy-linear";

    let { value, class: className = "" }: { value: string; class?: string } = $props();
</script>

<Clipboard.Root
    {value}
    timeout={1500}
    translations={{ triggerLabel: (copied) => (copied ? `Copied ${value}` : `Copy ${value}`) }}
    class={cn("flex min-w-0", className)}
>
    <Clipboard.Trigger
        class="group/copy flex min-w-0 cursor-pointer items-center gap-1 rounded-md font-mono text-xs text-taupe-400 transition-colors duration-200 outline-none hover:text-taupe-100 focus-visible:ring-2 focus-visible:ring-taupe-400/70"
    >
        <span class="truncate">{value}</span>
        <Clipboard.Context>
            {#snippet render(clipboard)}
                {#if clipboard().copied}
                    <SolarCheck class="size-3.5 shrink-0 {TONE_TEXT.green}" />
                {:else}
                    <SolarCopy
                        class="size-3.5 shrink-0 opacity-0 transition-opacity group-hover/copy:opacity-100 group-focus-visible/copy:opacity-100"
                    />
                {/if}
            {/snippet}
        </Clipboard.Context>
    </Clipboard.Trigger>
</Clipboard.Root>
