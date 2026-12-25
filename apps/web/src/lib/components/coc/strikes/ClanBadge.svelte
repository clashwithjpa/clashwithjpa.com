<script lang="ts">
    import Icon from "#lib/components/ui/Icon.svelte";
    import { cn } from "#lib/utils.js";

    let { src, class: className = "" }: { src: string | null; class?: string } = $props();

    let broken = $state<string | null>(null);
    const styles = $derived(cn("shrink-0 object-contain drop-shadow-[0_3px_3px_rgba(0,0,0,0.6)]", className));
</script>

{#if src && src !== broken}
    <img {src} alt="" class={styles} onerror={() => (broken = src)} />
{:else}
    <Icon name="labels/clan-war-league" class={styles} />
{/if}
