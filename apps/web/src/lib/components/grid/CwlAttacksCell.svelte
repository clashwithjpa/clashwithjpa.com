<script lang="ts">
    import { TONE_TEXT } from "#lib/components/ui/tones.js";
    let { attacks, loading = false }: { attacks?: number; loading?: boolean } = $props();
</script>

{#if attacks == null}
    {#if loading}
        <span class="block h-3.5 w-10 skeleton"></span>
    {:else}
        <span class="text-taupe-500">-</span>
    {/if}
{:else}
    <span class="font-medium tabular-nums {attacks >= 7 ? TONE_TEXT.green : TONE_TEXT.red}">{attacks}/7</span>
{/if}
