<script lang="ts">
    import Avatar from "#lib/components/ui/Avatar.svelte";
    import type { Role } from "#lib/config/roles.js";
    import { formatDateTime, formatRelativeTime } from "#lib/utils.js";
    import type { Snippet } from "svelte";

    let {
        by,
        edited = false,
        children,
        actions,
    }: {
        by: { author: string; authorImage: string | null; authorRole: string | null; mine: boolean; createdAt: string };
        edited?: boolean;
        children?: Snippet;
        actions?: Snippet;
    } = $props();
</script>

<div class="flex min-w-0 gap-3" data-avatar-host>
    <Avatar src={by.authorImage} role={(by.authorRole as Role | null) ?? "unverified"} size="sm" />
    <div class="flex min-w-0 flex-1 flex-col gap-1">
        <div class="flex min-h-10 items-center gap-2">
            <p class="flex min-w-0 flex-1 flex-col leading-tight">
                <span class="truncate text-sm font-semibold text-taupe-50">
                    {by.author}{#if by.mine}<span class="font-normal text-taupe-400">&nbsp;(you)</span>{/if}
                </span>
                <time class="text-xs text-taupe-400" datetime={by.createdAt} data-tip={formatDateTime(by.createdAt)}>
                    {formatRelativeTime(by.createdAt)}{edited ? " · edited" : ""}
                </time>
            </p>
            {@render actions?.()}
        </div>
        {@render children?.()}
    </div>
</div>
