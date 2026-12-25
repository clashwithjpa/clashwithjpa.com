<script lang="ts">
    import Avatar from "#lib/components/ui/Avatar.svelte";
    import TownHall from "#lib/components/ui/TownHall.svelte";
    import type { Role } from "#lib/config/roles.js";
    import { cn } from "#lib/utils.js";
    import type { Snippet } from "svelte";
    import type { Person } from "./strikes";

    let { player, class: className = "", children }: { player: Person; class?: string; children?: Snippet } = $props();

    const owner = $derived(player.owner ? (player.owner.name ?? "Unknown") : "Not linked");
</script>

<span class={cn("flex min-w-0 flex-1 items-center gap-2.5", className)}>
    <TownHall level={player.townHall} class="size-8" />
    <span class="flex min-w-0 flex-1 flex-col gap-0.5 text-left">
        <span class="@container/player">
            <span class="flex items-center gap-2 @min-[13rem]/player:grid @min-[13rem]/player:grid-cols-2 @min-[13rem]/player:gap-3">
                <span class="min-w-0 flex-1 truncate text-sm font-medium text-taupe-100">{player.name}</span>
                <span class="flex min-w-0 items-center gap-2 @min-[13rem]/player:pointer-events-none" data-tip={owner}>
                    <Avatar
                        ghost={!player.owner}
                        src={player.owner?.image}
                        discordId={player.owner?.discordId}
                        role={(player.owner?.role as Role) || "unverified"}
                        size="xs"
                        class="size-6 @min-[13rem]/player:size-7"
                    />
                    <span
                        class={cn(
                            "sr-only truncate text-sm @min-[13rem]/player:not-sr-only @min-[13rem]/player:truncate",
                            player.owner ? "text-taupe-300" : "text-taupe-500",
                        )}
                    >
                        {owner}
                    </span>
                </span>
            </span>
        </span>
        {@render children?.()}
    </span>
</span>
