<script lang="ts">
    import Button from "#lib/components/ui/Button.svelte";
    import SolarEye from "~icons/solar/eye-bold-duotone";

    let { label, onclick }: { label: string; onclick: () => void } = $props();
</script>

<Button size="icon" variant="ghost" class="text-taupe-500" aria-label={label} data-tip={label} {onclick}><SolarEye /></Button>
