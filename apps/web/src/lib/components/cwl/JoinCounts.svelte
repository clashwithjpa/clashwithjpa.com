<script lang="ts">
    import { TONE_TEXT } from "#lib/components/ui/tones.js";
    import { cn } from "#lib/utils.js";

    let {
        joined,
        placed,
        extra,
        started = false,
        class: className = "",
    }: {
        joined: number;
        placed: number;
        extra: number;
        started?: boolean;
        class?: string;
    } = $props();

    const missing = $derived(placed - joined);
</script>

{#snippet count(n: number, label: string)}
    <span><span class="font-semibold text-taupe-100">{n}</span> {label}</span>
{/snippet}

<span class={cn("flex items-center gap-3 text-xs whitespace-nowrap text-taupe-400 tabular-nums", className)}>
    {#if !missing}
        <span class="font-medium {TONE_TEXT.green}">{started ? "All in CWL" : "All joined"}</span>
    {:else}
        {@render count(joined, started ? "in CWL" : "joined")}
        {@render count(missing, started ? "not in CWL" : "missing")}
    {/if}
    {#if extra}<span data-tip="In {started ? 'its CWL' : 'the clan'}, but not placed there">{@render count(extra, "extra")}</span>{/if}
</span>
