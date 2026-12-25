<script lang="ts">
    import Badge from "#lib/components/ui/Badge.svelte";
    import RawPopup from "#lib/components/ui/RawPopup.svelte";
    import { TONE, TONE_HOVER } from "#lib/components/ui/tones.js";

    type Season = { id: number; name: string };

    let {
        seasons,
        awarded,
        onToggle,
        limit,
    }: { seasons: Season[]; awarded: number[]; onToggle: (seasonId: number, selected: boolean) => void; limit?: number } = $props();

    let shown = $derived(limit ? seasons.slice(0, limit) : seasons);
    let older = $derived(limit ? seasons.slice(limit) : []);
    let olderAwarded = $derived(older.filter((s) => awarded.includes(s.id)).length);
</script>

{#snippet seasonBadge(s: Season)}
    {const checked = $derived(awarded.includes(s.id))}
    <Badge variant="checkbox" size="button" {checked} content={s.name} onclick={() => onToggle(s.id, !checked)} />
{/snippet}

{#if seasons.length === 0}
    <span class="text-taupe-500">-</span>
{:else}
    <div class="flex items-center gap-1.5">
        {#each shown as s (s.id)}
            {@render seasonBadge(s)}
        {/each}
        {#if older.length > 0}
            <RawPopup placement="bottom-end" maxWidth="max-w-sm">
                {#snippet trigger()}
                    <span
                        class="flex rounded-lg px-2.5 py-1 text-xs transition-colors duration-200 {olderAwarded > 0
                            ? `${TONE.green} ${TONE_HOVER.green}`
                            : 'bg-taupe-800 text-taupe-300 hover:bg-taupe-700 hover:text-taupe-50'}"
                    >
                        +{older.length} more
                    </span>
                {/snippet}
                <div class="flex flex-col gap-2">
                    <span class="text-xs font-medium text-taupe-400">
                        Older seasons{#if olderAwarded > 0}&nbsp;· {olderAwarded} awarded{/if}
                    </span>
                    <div class="flex flex-wrap gap-1.5">
                        {#each older as s (s.id)}
                            {@render seasonBadge(s)}
                        {/each}
                    </div>
                </div>
            </RawPopup>
        {/if}
    </div>
{/if}
