<script lang="ts">
    import { TONE } from "#lib/components/ui/tones.js";
    import { cn } from "#lib/utils.js";

    type Hunk = { oldStart: number; oldLines: number; newStart: number; newLines: number; lines: string[] };

    let { hunks, truncated = false }: { hunks: Hunk[]; truncated?: boolean } = $props();
</script>

<div class="overflow-hidden rounded-2xl bg-taupe-800 py-2 font-mono text-xs">
    {#each hunks as hunk, h (h)}
        <div class="px-4 py-1 text-taupe-500">@@ −{hunk.oldStart},{hunk.oldLines} +{hunk.newStart},{hunk.newLines} @@</div>
        {#each hunk.lines as line, i (i)}
            {const sign = $derived(line[0])}
            <div
                class={cn(
                    "flex gap-2 px-4 py-0.5 whitespace-pre-wrap",
                    sign === "+" && TONE.green,
                    sign === "-" && TONE.red,
                    sign !== "+" && sign !== "-" && "text-taupe-400",
                )}
            >
                <span class="w-2 shrink-0 select-none">{sign === " " ? "" : sign}</span>
                <span class="min-w-0 wrap-break-word">{line.slice(1) || " "}</span>
            </div>
        {/each}
    {/each}
    {#if truncated}
        <div class="px-4 pt-2 font-sans text-taupe-400">Only the first few hundred lines of very large edits are kept.</div>
    {/if}
</div>
