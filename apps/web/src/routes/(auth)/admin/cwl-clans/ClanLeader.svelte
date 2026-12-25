<script lang="ts">
    import Avatar from "#lib/components/ui/Avatar.svelte";
    import TownHall from "#lib/components/ui/TownHall.svelte";
    import type { Role } from "#lib/config/roles.js";
    import type { GetAdminCwlClansResponse } from "@repo/clashofclans-client";

    let { clan }: { clan: GetAdminCwlClansResponse["data"]["clans"][number] } = $props();

    const townHall = $derived(clan.cocClanLeaderTownHall);
</script>

<div class="-mx-4 -mb-4 flex items-center justify-between gap-3 bg-taupe-800/50 px-4 py-2.5" data-avatar-host>
    <div
        class="flex max-w-3/5 shrink-0 items-center gap-2.5"
        data-tip={townHall ? `${clan.cocClanLeader}, Town Hall ${townHall}` : clan.cocClanLeader}
    >
        <TownHall level={townHall} class="size-8" />
        <div class="min-w-0">
            <p class="truncate text-sm font-medium text-taupe-50">{clan.cocClanLeader}</p>
            <p class="text-xs text-taupe-400">Leader</p>
        </div>
    </div>
    {#if clan.leader}
        <div class="flex min-w-0 items-center gap-2.5" data-tip={clan.leader.name}>
            <p class="truncate text-sm text-taupe-200">{clan.leader.name}</p>
            <Avatar src={clan.leader.image} discordId={clan.leader.discordId} role={(clan.leader.role as Role) || "unverified"} size="xs" />
        </div>
    {:else}
        <div class="flex min-w-0 items-center gap-2.5 text-taupe-500">
            <p class="truncate text-sm">Not linked</p>
            <Avatar ghost size="xs" />
        </div>
    {/if}
</div>
