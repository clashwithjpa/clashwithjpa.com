<script lang="ts">
    import { TONE, TONE_TEXT } from "#lib/components/ui/tones.js";
    import { cn } from "#lib/utils.js";
    import SolarEyeClosed from "~icons/solar/eye-closed-bold-duotone";
    import SolarFlag from "~icons/solar/flag-bold-duotone";
    import { VIEWS, type Counts, type View } from "./views";

    let { counts, view, onSelect }: { counts: Counts | undefined; view: View; onSelect: (view: View) => void } = $props();
</script>

<div class="grid grid-cols-2 gap-2 @[900px]:grid-cols-4 @[900px]:gap-3" role="group" aria-label="Show">
    {#each VIEWS as option (option.key)}
        {const hidden = $derived(option.status === "hidden")}
        {const tone = $derived(hidden ? "red" : "amber")}
        {const count = $derived(counts?.[option.kind][option.status])}
        {const active = $derived(option.key === view.key)}
        {const Icon = $derived(hidden ? SolarEyeClosed : SolarFlag)}
        <button
            type="button"
            aria-pressed={active}
            onclick={() => onSelect(option)}
            class={cn(
                "tap flex min-w-0 items-center gap-3 rounded-2xl p-3 text-left outline-none focus-visible:ring-2 focus-visible:ring-taupe-400/70 sm:p-4",
                !active && "bg-taupe-900 hover:bg-taupe-800",
                active && !count && "bg-taupe-700 hover:bg-taupe-700/80",
                active && !!count && (hidden ? "bg-red-500/20 hover:bg-red-500/30" : "bg-amber-500/20 hover:bg-amber-500/30"),
            )}
        >
            <span class={cn("grid size-10 shrink-0 place-items-center rounded-xl", TONE[count ? tone : "ghost"])}><Icon class="size-5.5" /></span>
            <span class="flex min-w-0 flex-col">
                <span class={cn("flex h-7 items-center text-xl font-semibold tabular-nums", count ? TONE_TEXT[tone] : "text-taupe-400")}>
                    {#if counts}{count}{:else}<span class="h-5 w-6 skeleton"></span>{/if}
                </span>
                <span class={cn("text-xs leading-4", active ? "text-taupe-100" : "text-taupe-400")}>{option.label}</span>
            </span>
        </button>
    {/each}
</div>
