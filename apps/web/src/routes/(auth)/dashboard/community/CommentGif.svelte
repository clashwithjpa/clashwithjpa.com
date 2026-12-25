<script lang="ts">
    import { gifUrl } from "./gif";

    let { link }: { link: string } = $props();
    let failed = $state(false);
    let loaded = $state(false);
</script>

{#if failed}{link}{:else}
    <span class="relative my-1 block w-fit max-w-full overflow-hidden rounded-2xl whitespace-normal">
        {#if !loaded}<span class="absolute inset-0 skeleton"></span>{/if}
        <img
            src={gifUrl(link)}
            alt="GIF"
            loading="lazy"
            onload={() => (loaded = true)}
            onerror={() => (failed = true)}
            class="relative block aspect-[auto_4/3] h-56 max-w-full object-contain object-left"
        />
    </span>
{/if}
