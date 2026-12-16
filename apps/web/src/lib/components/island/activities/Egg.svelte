<script lang="ts">
    import type { Picture } from "@sveltejs/enhanced-img";
    import Pill from "./Pill.svelte";

    let { art, text, sub }: { art: string | Picture; text: string; sub?: string } = $props();
</script>

<Pill title={text} subtitle={sub}>
    {#snippet lead()}
        <enhanced:img src={art} alt="" class="size-10 max-w-none object-contain" />
    {/snippet}
</Pill>
