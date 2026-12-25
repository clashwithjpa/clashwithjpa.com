<script lang="ts">
    import { TONE } from "#lib/components/ui/tones.js";
    import { cn } from "#lib/utils.js";
    import SolarAdd from "~icons/solar/add-linear";
    import { signed, stepPoints } from "./strikes";

    let { value, label, onChange }: { value: number; label: string; onChange: (value: number) => void } = $props();
</script>

{#snippet step(by: number, name: string)}
    <button
        type="button"
        aria-label="{name} for {label}"
        onclick={() => onChange(stepPoints(value, by))}
        class="tap grid h-7 w-6 place-items-center text-taupe-400 outline-none hover:bg-taupe-600 hover:text-taupe-50 focus-visible:ring-2 focus-visible:ring-taupe-400/70 @2xl:w-7"
    >
        {#if by > 0}<SolarAdd class="size-4" />{:else}<span class="h-0.5 w-3 rounded-full bg-current"></span>{/if}
    </button>
{/snippet}

<div class="flex shrink-0 items-center overflow-hidden rounded-lg bg-taupe-700" role="group" aria-label="Points for {label}">
    {@render step(-0.5, "Less")}
    <span class={cn("grid h-7 w-9 place-items-center text-sm font-semibold tabular-nums", value > 0 ? TONE.red : TONE.green)} aria-live="polite">
        {signed(value)}
    </span>
    {@render step(0.5, "More")}
</div>
