<script lang="ts">
    import Avatar from "#lib/components/ui/Avatar.svelte";
    import TownHall from "#lib/components/ui/TownHall.svelte";
    import type { Role } from "#lib/config/roles.js";
    import { cn } from "#lib/utils.js";
    import type { GetAdminCwlClansResponse } from "@repo/clashofclans-client";

    type Placed = GetAdminCwlClansResponse["data"]["clans"][number]["placed"][number];

    let {
        name,
        townHall,
        note,
        owner,
        onOpen,
        class: className = "",
    }: { name: string; townHall: number; note?: string; owner?: Placed["owner"] | null; onOpen: (userId: string) => void; class?: string } = $props();
</script>

<svelte:element
    this={owner ? "button" : "div"}
    type={owner ? "button" : undefined}
    role={owner ? "button" : undefined}
    class={cn(
        "flex min-h-12 w-full items-center gap-3 px-4 py-1 text-left text-sm outline-none",
        owner && "transition-colors duration-200 hover:bg-taupe-700/40 focus-visible:ring-2 focus-visible:ring-taupe-400/70 focus-visible:ring-inset",
        className,
    )}
    onclick={owner ? () => onOpen(owner.id) : undefined}
>
    <TownHall level={townHall} class="size-8" />
    <span class="flex min-w-0 flex-1 flex-col">
        <span class="truncate font-medium text-taupe-100">{name}</span>
        {#if note}<span class="truncate text-xs text-taupe-400">{note}</span>{/if}
    </span>
    {#if owner}
        <span class="flex min-w-0 flex-1 items-center gap-2 @md:max-w-52">
            <Avatar src={owner.image} discordId={owner.discordId} role={(owner.role as Role) || "unverified"} size="xs" class="size-7" />
            <span class="truncate text-taupe-300">{owner.name}</span>
        </span>
    {/if}
</svelte:element>
