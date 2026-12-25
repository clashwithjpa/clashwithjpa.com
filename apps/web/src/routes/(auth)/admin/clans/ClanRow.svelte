<script lang="ts" module>
    import LeagueBadge from "#lib/components/LeagueBadge.svelte";
    import type { GetCocClanResponse } from "@repo/clashofclans-client";

    /** Undefined while loading, null when the game had nothing. */
    export type LiveClan = GetCocClanResponse["data"]["clan"] | null | undefined;

    export const ROW =
        "grid grid-cols-[minmax(0,1fr)_3.5rem_2.25rem] items-center gap-x-3 border-b border-taupe-900 @md:grid-cols-[minmax(0,1fr)_7rem_2.25rem] @md:gap-x-4 gap-y-2 px-3 py-2.5 @4xl:h-14 @4xl:grid-cols-[minmax(0,2fr)_minmax(8rem,1.1fr)_minmax(8.5rem,1.2fr)_minmax(4.5rem,0.8fr)_minmax(5.5rem,0.8fr)_minmax(5.5rem,0.8fr)_2.25rem] @4xl:gap-x-6 @4xl:py-0";
    export const DETAILS = "order-last col-span-full flex min-h-5 flex-wrap items-center gap-x-3.5 gap-y-1 @md:pl-12 @4xl:contents";

    export const MAX_MEMBERS = 50;
</script>

<script lang="ts">
    import type { Clan } from "#lib/components/ClanFormSidebar.svelte";
    import CopyTag from "#lib/components/grid/CopyTag.svelte";
    import Button from "#lib/components/ui/Button.svelte";
    import ConfirmationDialog from "#lib/components/ui/ConfirmationDialog.svelte";
    import Icon from "#lib/components/ui/Icon.svelte";
    import Spinner from "#lib/components/ui/Spinner.svelte";
    import { TONE_TEXT } from "#lib/components/ui/tones.js";
    import { cn } from "#lib/utils.js";
    import SolarShield from "~icons/solar/shield-bold-duotone";
    import SolarTrashBinTrash from "~icons/solar/trash-bin-trash-bold-duotone";

    let {
        clan,
        live,
        selected,
        removing,
        onOpen,
        onRemove,
    }: { clan: Clan; live: LiveClan; selected: boolean; removing: boolean; onOpen: () => void; onRemove: () => void } = $props();

    const name = $derived(clan.cocClanName ?? "Unnamed clan");
    const requirements = $derived([
        { label: "Attacks", icon: "labels/attacks", value: clan.attacksRequirement },
        { label: "Donations", icon: "labels/donations", value: clan.donationsRequirement },
        { label: "Clan games", icon: "labels/clan-games", value: clan.clangamesRequirement },
    ]);
</script>

<!-- The button below is the keyboard way in. This catches clicks on parts with a tooltip. -->
<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_noninteractive_element_interactions -->
<li
    class={cn(ROW, "relative cursor-pointer transition-colors duration-150 hover:bg-taupe-900", selected && "bg-taupe-900")}
    onclick={(e) => !(e.target as Element).closest("button") && onOpen()}
>
    <button
        type="button"
        class="absolute inset-0 cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-taupe-400/70 focus-visible:ring-inset"
        aria-label="Edit {name}"
        aria-pressed={selected}
        onclick={onOpen}
    ></button>

    <div class="pointer-events-none flex min-w-0 items-center gap-3">
        <div class="grid size-9 shrink-0 place-items-center">
            {#if live?.badgeUrls}
                <img src={live.badgeUrls.small} alt="" class="size-9 object-contain" loading="lazy" />
            {:else if live === undefined}
                <div class="size-8 skeleton rounded-xl"></div>
            {:else}
                <SolarShield class="size-7 text-taupe-600" />
            {/if}
        </div>
        <div class="flex min-w-0 flex-col">
            <span class="flex min-w-0 items-baseline gap-2">
                <span class="truncate text-sm font-medium text-taupe-50">{name}</span>
                <span class="shrink-0 font-mono text-xs text-taupe-400">{clan.cocClanCode}</span>
            </span>
            <span class="flex min-w-0 items-center gap-2 text-xs text-taupe-400">
                {#if clan.cocClanLevel !== null}<span class="hidden shrink-0 tabular-nums @md:inline">Level {clan.cocClanLevel}</span>{/if}
                <CopyTag value={clan.cocClanTag} class="pointer-events-auto relative" />
            </span>
        </div>
    </div>

    <div class="pointer-events-none flex max-w-48 min-w-0 flex-col gap-1.5">
        {#if live}
            {const full = $derived(live.members >= MAX_MEMBERS)}
            <div class="flex items-baseline justify-between gap-2 text-xs">
                <span class="text-taupe-400 tabular-nums"><span class="font-medium text-taupe-100">{live.members}</span>/{MAX_MEMBERS}</span>
                <span class={cn("hidden @md:inline", full ? "text-taupe-400" : TONE_TEXT.green)}>
                    {full ? "Full" : `${MAX_MEMBERS - live.members} open`}
                </span>
            </div>
            <div class="h-1 w-full overflow-hidden rounded-full bg-taupe-800">
                <div
                    class="h-full rounded-full {full ? 'bg-taupe-500' : 'bg-emerald-500'}"
                    style:width="{(Math.min(live.members, MAX_MEMBERS) / MAX_MEMBERS) * 100}%"
                ></div>
            </div>
        {:else if live === undefined}
            <div class="flex h-4 items-center"><div class="h-3 w-10 skeleton"></div></div>
            <div class="h-1 w-full skeleton rounded-full"></div>
        {:else}
            <span class="text-sm text-taupe-500">-</span>
        {/if}
    </div>

    <div class={cn(DETAILS, "pointer-events-none text-xs text-taupe-200 @4xl:text-sm")}>
        {#if live === undefined}
            <div class="h-3 w-20 skeleton"></div>
        {:else if live?.warLeague}
            <span class="flex min-w-0 items-center gap-1.5 text-xs @4xl:text-sm">
                <LeagueBadge league={live?.warLeague?.name ?? ""} class="size-5 @4xl:size-6" />
                <span class="sr-only">War league</span>
                <span class="truncate">{live.warLeague.name.replace(/ League/, "")}</span>
            </span>
        {:else}
            <span class="hidden text-sm text-taupe-500 @4xl:block">-</span>
        {/if}
        {#each requirements as { label, icon, value } (label)}
            <span class="pointer-events-auto relative flex w-fit items-center gap-1.5 text-xs @4xl:text-sm" data-tip="{label} needed">
                <Icon name={icon} class="size-4 shrink-0 @4xl:size-5" />
                <span class="sr-only">{label}</span>
                <span class="tabular-nums">{value.toLocaleString("en-US")}</span>
            </span>
        {/each}
    </div>

    <ConfirmationDialog
        title="Remove clan?"
        description="{name} ({clan.cocClanTag}) will be removed from JPA. This cannot be undone."
        confirmText="Remove"
        tone="danger"
        onConfirm={onRemove}
    >
        <Button
            size="icon"
            variant="ghost-danger"
            class="relative text-taupe-400 hover:text-red-400"
            aria-label="Remove {name}"
            data-tip="Remove {name}"
            disabled={removing}
        >
            {#if removing}<Spinner />{:else}<SolarTrashBinTrash />{/if}
        </Button>
    </ConfirmationDialog>
</li>
