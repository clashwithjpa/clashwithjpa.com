<script lang="ts">
    import Icon from "#lib/components/ui/Icon.svelte";
    import { cn } from "#lib/utils.js";
    import { warLeagueUrl } from "#lib/utils/game.js";

    let { league, class: className = "" }: { league: string; class?: string } = $props();

    let broken = $state<string | null>(null);
    const src = $derived(warLeagueUrl(league));
</script>

{#if src && src !== broken}
    <img {src} alt="" class={cn("size-7 shrink-0 object-contain", className)} loading="lazy" onerror={() => (broken = src)} />
{:else}
    <Icon name="labels/clan-war-league" class={cn("size-7 bg-contain bg-center", className)} />
{/if}
