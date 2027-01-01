<script lang="ts">
    import JoinBar from "#lib/components/cwl/JoinBar.svelte";
    import JoinCounts from "#lib/components/cwl/JoinCounts.svelte";
    import { TONE_TEXT } from "#lib/components/ui/tones.js";
    import type { Roster } from "#lib/utils/roster.js";
    import { compareRoster, type CwlClan } from "./clans";

    let { clan, roster, onRetry }: { clan: CwlClan; roster: Roster | undefined; onRetry: () => void } = $props();

    const status = $derived(compareRoster(clan, roster));
</script>

<div class="flex flex-col gap-2">
    <JoinBar joined={status ? status.joined.length : null} placed={clan.placed.length} />
    <div class="flex h-4 items-center gap-2 text-xs">
        {#if status}
            <JoinCounts joined={status.joined.length} placed={clan.placed.length} extra={status.extra.length} started={status.started} />
        {:else if roster}
            <span class="font-medium {TONE_TEXT.red}">Couldn't check who joined</span>
            <button
                type="button"
                class="pointer-events-auto relative rounded-md text-taupe-100 underline underline-offset-2 outline-none focus-visible:ring-2 focus-visible:ring-taupe-400/70"
                onclick={onRetry}
            >
                Try again
            </button>
        {:else}
            <span class="h-3 w-36 skeleton" role="status" aria-label="Checking who joined"></span>
        {/if}
    </div>
</div>
