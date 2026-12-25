<script lang="ts">
    import Avatar from "#lib/components/ui/Avatar.svelte";
    import Badge from "#lib/components/ui/Badge.svelte";
    import type { Role } from "#lib/config/roles.js";
    import CopyTag from "./CopyTag.svelte";

    let {
        name,
        image,
        discordId,
        role,
        banned = false,
    }: { name?: string | null; image?: string | null; discordId?: string | null; role?: string | null; banned?: boolean } = $props();
</script>

<div class="flex min-w-0 items-center gap-3">
    <Avatar src={image || null} {discordId} role={(role as Role) || "unverified"} size="xs" class="size-9" />
    <div class="flex min-w-0 flex-col">
        <span class="flex min-w-0 items-center gap-1.5">
            <span class="truncate text-sm font-medium text-taupe-100">{name || "Unknown"}</span>
            {#if banned}<Badge variant="red" content="Banned" />{/if}
        </span>
        {#if discordId}<CopyTag value={discordId} />{/if}
    </div>
</div>
