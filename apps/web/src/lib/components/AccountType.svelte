<script lang="ts">
    import Badge from "#lib/components/ui/Badge.svelte";
    import SolarGlobal from "~icons/solar/global-bold-duotone";
    import SolarShieldCheck from "~icons/solar/shield-check-bold-duotone";

    let { external = false }: { external?: boolean } = $props();
</script>

<Badge
    variant={external ? "purple" : "ghost"}
    content={external ? "External" : "Main"}
    icon={external ? SolarGlobal : SolarShieldCheck}
    iconSize="size-3.5"
/>
