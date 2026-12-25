<script lang="ts">
    import Button from "#lib/components/ui/Button.svelte";
    import { TONE_TEXT } from "#lib/components/ui/tones.js";
    import { actorOf, describe, fieldLabel, type AuditEntry, type AuditResolver } from "#lib/config/auditLog.js";
    import { Clipboard } from "@ark-ui/svelte/clipboard";
    import type { Snippet } from "svelte";
    import SolarArrowRight from "~icons/solar/arrow-right-linear";
    import SolarCheck from "~icons/solar/check-linear";
    import SolarIncognito from "~icons/solar/incognito-bold-duotone";
    import SolarKey from "~icons/solar/key-bold-duotone";
    import SolarLinkRound from "~icons/solar/link-round-bold-duotone";
    import SolarSettings from "~icons/solar/settings-bold-duotone";
    import AuditActorAvatar from "./AuditActorAvatar.svelte";
    import AuditChanges from "./AuditChanges.svelte";
    import AuditMention from "./AuditMention.svelte";
    import AuditSentence from "./AuditSentence.svelte";
    import AuditTextDiff from "./AuditTextDiff.svelte";
    import AuditTree from "./AuditTree.svelte";
    import AuditValueView from "./AuditValueView.svelte";
    import { setManageUser } from "./manageUser";

    export type AuditFilterRequest = { involvingUserId?: string; targetType?: string; targetId?: string; q?: string };

    let {
        entry,
        resolver,
        link,
        onFilter,
        onManageUser,
    }: {
        entry: AuditEntry;
        resolver: AuditResolver;
        link: string;
        onFilter: (filter: AuditFilterRequest, label: string) => void;
        onManageUser?: (userId: string) => void;
    } = $props();

    // Set again, as a panel is rendered by the layout and misses what the page set.
    setManageUser((id) => onManageUser?.(id));

    const actor = $derived(actorOf(entry, resolver));
    // Stopping an impersonation runs inside the impersonated session, so there the impersonator is the actor.
    const impersonatorId = $derived(
        entry.context?.impersonatorId && entry.context.impersonatorId !== entry.actorId ? entry.context.impersonatorId : null,
    );
    const meta = $derived((entry.metadata ?? {}) as Record<string, unknown>);
    const hunks = $derived(
        Array.isArray(meta.hunks)
            ? (meta.hunks as { oldStart: number; oldLines: number; newStart: number; newLines: number; lines: string[] }[])
            : null,
    );
    const itemsTotal = $derived(typeof meta.itemsTotal === "number" ? meta.itemsTotal : (entry.items?.length ?? 0));
</script>

{#snippet section(title: string, extra: string | null, children: Snippet)}
    <section class="flex flex-col gap-2">
        <div class="flex items-baseline justify-between gap-3">
            <h3 class="text-sm font-semibold text-taupe-100">{title}</h3>
            {#if extra}<span class="text-xs text-taupe-400">{extra}</span>{/if}
        </div>
        {@render children()}
    </section>
{/snippet}

{#snippet changes()}
    <div class="rounded-2xl bg-taupe-800 px-4 py-3">
        <AuditChanges changes={entry.changes!} {resolver} />
    </div>
{/snippet}

{#snippet textChanges()}
    <AuditTextDiff hunks={hunks!} truncated={meta.truncated === true} />
{/snippet}

{#snippet items()}
    <div class="flex flex-col gap-3 rounded-2xl bg-taupe-800 px-4 py-3">
        {#each entry.items! as item, i (i)}
            <div class="flex flex-col gap-0.5 text-sm">
                <div class="text-taupe-300">
                    <AuditMention entity={item.entity} {resolver} />
                    {#if item.owner}
                        <span class="text-taupe-500">·</span>
                        <span class="text-xs"><AuditMention entity={item.owner} {resolver} /></span>
                    {/if}
                </div>
                {#each item.changes ?? [] as c (c.field)}
                    <div class="flex flex-wrap items-center gap-x-1.5 text-xs">
                        <span class="text-taupe-400">{fieldLabel(c.field)}</span>
                        {#if "before" in c}
                            <AuditValueView field={c.field} value={c.before} {resolver} muted />
                            {#if "after" in c}<SolarArrowRight class="size-3 text-taupe-500" />{/if}
                        {/if}
                        {#if "after" in c}<AuditValueView field={c.field} value={c.after} {resolver} />{/if}
                    </div>
                {/each}
            </div>
        {/each}
    </div>
{/snippet}

{#snippet people()}
    <AuditTree
        {entry}
        {impersonatorId}
        {resolver}
        onPick={(e, name) => (e.type === "user" && e.id ? onFilter({ involvingUserId: e.id }, name) : e.id && onFilter({ q: e.id }, name))}
    />
{/snippet}

<div class="flex flex-col gap-6">
    <div class="flex items-center gap-3.5" data-avatar-host>
        <AuditActorAvatar {entry} {resolver} size="sm" />
        <div class="flex min-w-0 flex-col gap-1">
            <p class="text-sm leading-6 text-taupe-300">
                {#if actor}
                    <AuditMention entity={{ type: "user", id: entry.actorId }} {resolver} nameOnly />
                {:else}
                    <span class="font-medium text-taupe-50">System</span>
                {/if}
                <AuditSentence segments={describe(entry)} {resolver} />
            </p>
            {#if entry.source === "api"}
                <p class="flex items-center gap-1.5 text-xs text-taupe-400">
                    <SolarKey class="size-4 shrink-0 {TONE_TEXT.green}" />
                    <span>Through the API key <span class="text-taupe-200">{entry.apiKeyName ?? "unnamed"}</span></span>
                </p>
            {/if}
            {#if impersonatorId}
                <p class="flex items-center gap-1.5 text-xs text-taupe-400">
                    <SolarIncognito class="size-4 shrink-0 {TONE_TEXT.purple}" />
                    <span>While <AuditMention entity={{ type: "user", id: impersonatorId }} {resolver} /> was impersonating them</span>
                </p>
            {/if}
        </div>
    </div>

    {#if entry.changes?.length}{@render section("What changed", null, changes)}{/if}
    {#if hunks?.length}
        {@render section("Text changes", `${meta.linesAdded ?? 0} added, ${meta.linesRemoved ?? 0} removed`, textChanges)}
    {/if}
    {#if entry.items?.length}
        {@render section(
            "Affected",
            itemsTotal > entry.items.length ? `first ${entry.items.length} of ${itemsTotal.toLocaleString()}` : String(itemsTotal),
            items,
        )}
    {/if}
    {@render section("How it happened", "Pick one to filter the log", people)}

    <div class="flex flex-wrap gap-2">
        <Clipboard.Root value={link} timeout={1500}>
            <Clipboard.Trigger
                class="tap flex h-10 items-center gap-2 rounded-2xl bg-taupe-800 px-4 text-sm font-medium text-taupe-100 outline-none hover:bg-taupe-700 focus-visible:ring-2 focus-visible:ring-taupe-400/70"
            >
                <Clipboard.Indicator class="flex items-center gap-2">
                    {#snippet copied()}<SolarCheck class="size-4.5 {TONE_TEXT.green}" />Link copied{/snippet}
                    <SolarLinkRound class="size-4.5" />Copy link
                </Clipboard.Indicator>
            </Clipboard.Trigger>
        </Clipboard.Root>
        {#if onManageUser && entry.actorId && !resolver.user(entry.actorId).ghost}
            <Button class="min-w-0 shrink" onclick={() => onManageUser(entry.actorId!)}>
                <SolarSettings class="size-4.5 shrink-0" /><span class="truncate">Manage {resolver.user(entry.actorId).name}</span>
            </Button>
        {/if}
    </div>
</div>
