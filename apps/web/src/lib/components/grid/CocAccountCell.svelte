<script lang="ts">
    import AccountType from "#lib/components/AccountType.svelte";
    import Badge from "#lib/components/ui/Badge.svelte";
    import TownHall from "#lib/components/ui/TownHall.svelte";
    import CopyTag from "./CopyTag.svelte";
    import OpenDetails from "./OpenDetails.svelte";

    let {
        account,
        eligible = false,
        onOpen,
    }: {
        account: { townHall?: number | null; cocAccountName?: string; cocAccountTag: string; isExternal?: boolean };
        eligible?: boolean;
        onOpen: () => void;
    } = $props();
</script>

<div class="flex w-full min-w-0 items-center gap-3">
    <div class="shrink-0" data-tip={account.townHall ? `Town Hall ${account.townHall}` : "Town Hall not known yet"}>
        <TownHall level={account.townHall} class={account.townHall ? "size-9" : "size-9 bg-taupe-800"} />
    </div>
    <div class="flex min-w-0 flex-1 flex-col">
        {#if account.cocAccountName}
            <span class="truncate text-sm font-medium text-taupe-100">{account.cocAccountName}</span>
        {/if}
        <CopyTag value={account.cocAccountTag} class={account.cocAccountName ? "" : "**:text-sm"} />
    </div>
    {#if account.isExternal || eligible}
        <div class="flex shrink-0 flex-col items-end gap-0.5">
            {#if account.isExternal}<AccountType external />{/if}
            {#if eligible}<Badge variant="green" content="Eligible" />{/if}
        </div>
    {/if}
    <OpenDetails label="View {account.cocAccountName ?? account.cocAccountTag}" onclick={onOpen} />
</div>
