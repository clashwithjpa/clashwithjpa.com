<script lang="ts">
    import Avatar from "#lib/components/ui/Avatar.svelte";
    import type { Role } from "#lib/config/roles.js";
    import { cn } from "#lib/utils.js";
    import type { StrikePlayer } from "./strikes";

    let { member, class: className = "" }: { member: NonNullable<StrikePlayer["member"]>; class?: string } = $props();
</script>

<span class={cn("flex min-w-0 items-center gap-1.5", className)}>
    <Avatar src={member.image} role={(member.role as Role) || "unverified"} size="xs" class="size-6 md:size-8" />
    <span class="truncate text-xs text-parchment/80 md:text-sm"><span class="sr-only">Linked to </span>{member.name}</span>
</span>
