<script lang="ts">
    import Badge from "#lib/components/ui/Badge.svelte";
    import Spinner from "#lib/components/ui/Spinner.svelte";

    let { status, wrongClan = "" }: { status: string; wrongClan?: string } = $props();
</script>

{#if status === "joined"}
    <Badge variant="green" content="In clan" />
{:else if status === "wrong-clan"}
    <div class="flex min-w-0 flex-col items-start gap-0.5" data-tip={wrongClan ? `Currently in ${wrongClan}` : undefined}>
        <Badge variant="blue" content="Wrong clan" />
        {#if wrongClan}
            <span class="max-w-full truncate text-xs text-taupe-400">{wrongClan}</span>
        {/if}
    </div>
{:else if status === "missing"}
    <Badge variant="amber" content="Not in clan" />
{:else if status === "error"}
    <Badge variant="red" content="Check failed" />
{:else if status === "unknown"}
    <Badge variant="ghost" content="Checking" icon={Spinner} />
{:else}
    <span class="text-taupe-500">-</span>
{/if}
