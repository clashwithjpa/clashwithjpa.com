<script lang="ts">
    import { cn } from "#lib/utils.js";
    import SolarShield from "~icons/solar/shield-bold-duotone";

    let { src, class: className = "" }: { src: string | null | undefined; class?: string } = $props();

    let broken = $state<string | null>(null);
</script>

{#if src && src !== broken}
    <img {src} alt="" class={cn("size-7 shrink-0 object-contain", className)} loading="lazy" onerror={() => (broken = src)} />
{:else}
    <SolarShield class={cn("size-7 shrink-0 text-taupe-600", className)} />
{/if}
