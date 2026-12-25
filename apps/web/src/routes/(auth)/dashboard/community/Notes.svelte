<script lang="ts">
    import Markdown from "#lib/components/ui/Markdown.svelte";
    import CommentGif from "./CommentGif.svelte";
    import { splitGifs } from "./gif";

    let { text, gifs = false }: { text: string; gifs?: boolean } = $props();
</script>

{#snippet withGifs(value: string)}
    {#each splitGifs(value) as part, i (i)}{#if part.gif}{#key part.text}<CommentGif link={part.text} />{/key}{:else}{part.text}{/if}{/each}
{/snippet}

<Markdown {text} plain={gifs ? withGifs : undefined} />
