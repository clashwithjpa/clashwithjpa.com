<script lang="ts">
    import ClanBadge from "#lib/components/ClanBadge.svelte";
    import Badge from "#lib/components/ui/Badge.svelte";
    import type { Tone } from "#lib/components/ui/tones.js";
    import CopyTag from "./CopyTag.svelte";

    let {
        tag,
        name,
        badge,
        empty = "No clan",
        emptyTone,
        copyable = true,
    }: {
        tag: string | null | undefined;
        name: string | null | undefined;
        badge: string | null | undefined;
        empty?: string;
        emptyTone?: Tone;
        copyable?: boolean;
    } = $props();
</script>

{#if tag}
    <div class="flex min-w-0 items-center gap-2.5">
        <ClanBadge src={badge} />
        <div class="flex min-w-0 flex-col">
            <span class="truncate text-sm text-taupe-200">{name ?? "Unknown clan"}</span>
            {#if copyable}
                <CopyTag value={tag} />
            {:else}
                <span class="truncate font-mono text-xs text-taupe-400">{tag}</span>
            {/if}
        </div>
    </div>
{:else if emptyTone}
    <Badge content={empty} variant={emptyTone} class="font-medium" />
{:else}
    <span class="text-taupe-400">{empty}</span>
{/if}
