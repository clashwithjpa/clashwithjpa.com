<script lang="ts">
    import WarDays from "#lib/components/cwl/WarDays.svelte";
    import Badge from "#lib/components/ui/Badge.svelte";
    import Spinner from "#lib/components/ui/Spinner.svelte";
    import { cn } from "#lib/utils.js";
    import type { MemberWars } from "#lib/utils/roster.js";

    let { status, wrongClan = "", wars }: { status: string; wrongClan?: string; wars?: MemberWars } = $props();
</script>

{#if status === "joined"}
    <div class="flex flex-col items-start gap-0.5">
        <Badge variant="green" content="Joined" />
        {#if wars}<WarDays {...wars} />{/if}
    </div>
{:else if status === "wrong-clan"}
    <div class="flex min-w-0 flex-col items-start gap-0.5" data-tip={wrongClan ? `Currently in ${wrongClan}` : undefined}>
        <div class={cn("flex max-w-full min-w-0", wars ? "items-center gap-1.5" : "flex-col items-start gap-0.5")}>
            <Badge variant="blue" content="Wrong clan" />
            {#if wrongClan}
                <span class="max-w-full truncate text-xs text-taupe-400">{wrongClan}</span>
            {/if}
        </div>
        {#if wars}<WarDays {...wars} />{/if}
    </div>
{:else if status === "missing"}
    <Badge variant="amber" content="Not joined" />
{:else if status === "error"}
    <Badge variant="red" content="Check failed" />
{:else if status === "unknown"}
    <Badge variant="ghost" content="Checking" icon={Spinner} />
{:else}
    <span class="text-taupe-500">-</span>
{/if}
