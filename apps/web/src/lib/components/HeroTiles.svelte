<script lang="ts">
    import GameTile from "#lib/components/GameTile.svelte";
    import { cn } from "#lib/utils.js";
    import { heroUrl, type Player } from "#lib/utils/game.js";

    let { heroes, class: className = "" }: { heroes: Player["heroes"]; class?: string } = $props();
</script>

<ul class={cn("flex flex-wrap gap-1.5", className)} aria-label="Heroes">
    {#each heroes as hero (hero.name)}
        <li><GameTile src={heroUrl(hero.name)} name={hero.name} level={hero.level} maxLevel={hero.maxLevel} /></li>
    {/each}
</ul>
