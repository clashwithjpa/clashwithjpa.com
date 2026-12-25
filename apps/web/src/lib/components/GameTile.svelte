<script lang="ts">
    import { TONE_TEXT } from "#lib/components/ui/tones.js";
    import Tooltip from "#lib/components/ui/Tooltip.svelte";
    import { cn } from "#lib/utils.js";

    let { src, name, level, maxLevel }: { src: string; name: string; level: number; maxLevel: number } = $props();

    const maxed = $derived(level === maxLevel);
</script>

<Tooltip title="{name} {level} of {maxLevel}{maxed ? ', maxed' : ''}" placement="top">
    <span class="flex h-13 w-10 flex-col overflow-hidden rounded-xl bg-taupe-950/50">
        <img {src} alt={name} class="h-9 w-full object-contain" loading="lazy" onerror={(e) => e.currentTarget.classList.add("invisible")} />
        <span class={cn("text-center text-xs leading-4 font-medium tabular-nums", maxed ? TONE_TEXT.green : "text-taupe-200")}>{level}</span>
    </span>
</Tooltip>
