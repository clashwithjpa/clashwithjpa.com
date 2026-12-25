<script lang="ts">
    import CocAccountSidebar, { type CocAccount } from "#lib/components/CocAccountSidebar.svelte";
    import CopyTag from "#lib/components/grid/CopyTag.svelte";
    import SidePanel from "#lib/components/shell/SidePanel.svelte";
    import TownHall from "#lib/components/ui/TownHall.svelte";
    import UserPanel, { type ManagedUser, type UserChange } from "#lib/components/UserPanel.svelte";
    import { num } from "#lib/utils.js";
    import type { Player } from "#lib/utils/game.js";
    import { getCocPlayer } from "@repo/clashofclans-client";

    let {
        onChanged,
        onPlayer,
    }: {
        onChanged?: () => void;
        onPlayer?: (id: number, player: Player) => void;
    } = $props();

    let panel = $state<SidePanel>();
    let userPanel = $state<UserPanel>();
    let account = $state.raw<CocAccount | null>(null);
    let player = $state.raw<Player | null>(null);
    let playerLoading = $state(true);

    const id = $derived(account?.id);
    const tag = $derived(account?.cocAccountTag);
    $effect(() => {
        if (!tag || id === undefined) return;
        let active = true;
        player = null;
        playerLoading = true;
        getCocPlayer({ path: { tag } })
            .then((res) => {
                if (!res.data) return;
                onPlayer?.(id, res.data.data.player);
                if (active) player = res.data.data.player;
            })
            .catch(() => {})
            .finally(() => {
                if (active) playerLoading = false;
            });
        return () => {
            active = false;
        };
    });

    const name = $derived(account?.name ?? player?.name ?? (playerLoading ? undefined : "Unknown player"));
    const townHall = $derived(num(account?.townHall, player?.townHallLevel));

    export function open(next: CocAccount) {
        account = next;
        panel?.open(String(next.id));
    }

    export function isOpenFor(id: number) {
        return !!panel?.isOpenFor(String(id));
    }

    function ownerChanged(change: UserChange, user: ManagedUser) {
        if (change === "removed") panel?.close();
        else if (account && user.discordId === account.discordUserId)
            account = { ...account, ownerName: user.name, ownerImage: user.image, ownerRole: user.role };
        if (change === "removed" || change === "role") onChanged?.();
    }

    function accountChanged(id: number, isExternal: boolean | null) {
        if (account?.id === id) {
            if (isExternal === null) panel?.close();
            else account = { ...account, isExternal };
        }
        onChanged?.();
    }
</script>

<SidePanel bind:this={panel} title={name}>
    {#snippet lead()}
        {#if townHall}
            <TownHall level={townHall} class="size-12" />
        {:else}
            <div class="size-12 shrink-0 skeleton rounded-2xl"></div>
        {/if}
    {/snippet}
    {#snippet sub()}{#if tag}<CopyTag value={tag} />{/if}{/snippet}
    {#if account}
        <CocAccountSidebar {account} {player} {playerLoading} onOpenOwner={(discordId) => userPanel?.openByDiscord(discordId)} />
    {/if}
</SidePanel>

<UserPanel bind:this={userPanel} onChanged={ownerChanged} onAccountChanged={accountChanged} />
