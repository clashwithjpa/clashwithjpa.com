<script lang="ts">
    import ClanBadge from "#lib/components/ClanBadge.svelte";
    import HoverCard from "#lib/components/ui/HoverCard.svelte";
    import { TONE_TEXT } from "#lib/components/ui/tones.js";
    import TownHall from "#lib/components/ui/TownHall.svelte";
    import type { ManagedUser } from "#lib/components/UserPanel.svelte";
    import { cn } from "#lib/utils.js";
    import { noClanText } from "#lib/utils/game.js";
    import { overlayScrollbar } from "#lib/utils/overlayScrollbar.js";

    let { accounts }: { accounts: NonNullable<ManagedUser["accounts"]> } = $props();

    const SHOWN = 3;
    const external = $derived(accounts.filter((a) => a.isExternal).length);
</script>

<HoverCard placement="right" class="pointer-events-auto relative flex items-center gap-1" contentClass="w-72 overflow-hidden p-0">
    {#snippet trigger()}
        {#each accounts.slice(0, SHOWN) as account, i (account.tag)}
            <TownHall level={account.townHall} class={cn("size-6 @3xl:size-7", i && "hidden @3xl:block")} />
        {/each}
        {#if accounts.length > 1}
            <span class="text-xs text-taupe-400 tabular-nums @3xl:hidden">+{accounts.length - 1}</span>
        {/if}
        {#if accounts.length > SHOWN}
            <span class="hidden text-xs text-taupe-400 tabular-nums @3xl:block">+{accounts.length - SHOWN}</span>
        {/if}
    {/snippet}
    <div class="flex h-11 items-center justify-between gap-3 px-4.5 text-xs">
        <span class="font-semibold text-taupe-50">{accounts.length} {accounts.length === 1 ? "account" : "accounts"}</span>
        {#if external}<span class={TONE_TEXT.purple}>{external} external</span>{/if}
    </div>
    <ul {@attach overlayScrollbar} class="flex max-h-72 flex-col gap-1 overflow-y-auto overscroll-contain p-1.5 pt-0 [--bar-end:1rem]">
        {#each accounts as account (account.tag)}
            <li class={cn("flex h-12 shrink-0 items-center gap-2.5 rounded-2xl px-3", account.isExternal && "bg-violet-500/15")}>
                <TownHall level={account.townHall} class="size-8" />
                <div class="flex min-w-0 flex-1 flex-col">
                    <span class={cn("truncate text-sm font-medium text-taupe-100", !account.name && "font-mono text-xs/5")}>
                        {account.name ?? account.tag}
                    </span>
                    <span class="flex min-w-0 items-center gap-1.5 text-xs text-taupe-400">
                        {#if account.clan}
                            <ClanBadge src={account.clan.badge} class="size-4" /><span class="truncate">{account.clan.name}</span>
                        {:else}
                            {noClanText(account)}
                        {/if}
                    </span>
                </div>
            </li>
        {/each}
    </ul>
</HoverCard>
