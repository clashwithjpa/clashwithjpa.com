<script lang="ts">
    import Button from "#lib/components/ui/Button.svelte";
    import Spinner from "#lib/components/ui/Spinner.svelte";
    import SolarUserId from "~icons/solar/user-id-bold-duotone";

    let { name, compact = false, onOpen }: { name: string; compact?: boolean; onOpen: () => Promise<void> } = $props();
    let opening = $state(false);

    async function open() {
        opening = true;
        await onOpen();
        opening = false;
    }
</script>

<Button size="sm" class={compact ? "@max-[339px]:px-2" : ""} disabled={opening} onclick={open} tooltip="Manage {name}">
    {#if opening}<Spinner class="size-4" />{:else}<SolarUserId class="size-4" />{/if}<span class={compact ? "@max-[339px]:sr-only" : ""}>Manage</span>
</Button>
