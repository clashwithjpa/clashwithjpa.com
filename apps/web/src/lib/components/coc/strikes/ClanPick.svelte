<script lang="ts">
    import Icon from "#lib/components/ui/Icon.svelte";
    import TablerChevronRight from "~icons/tabler/chevron-right";
    import ClanBadge from "./ClanBadge.svelte";
    import type { StrikeClan } from "./strikes";

    let { clan, href }: { clan: StrikeClan; href: string } = $props();
</script>

<a
    {href}
    class="press group flex min-w-0 items-center gap-3 rounded-2xl p-3 font-coc coc-plank transition-[filter] duration-200 hover:brightness-115 focus-visible:brightness-115"
>
    <ClanBadge src={clan.badge} class="size-14" />
    <span class="flex min-w-0 flex-1 flex-col gap-1.5">
        <span class="truncate text-lg leading-tight font-black text-white text-outline">{clan.name ?? clan.code}</span>
        <span class="flex flex-wrap items-center gap-1.5 text-xs font-bold">
            <span class="flex h-6 items-center rounded-lg px-2 coc-slot {clan.withStrikes ? 'text-parchment' : 'text-[#b9f07a]'}">
                {clan.withStrikes ? `${clan.withStrikes} with strikes` : "Clean sheet"}
            </span>
            {#if clan.atLimit}
                <span class="flex h-6 items-center gap-1 rounded-lg px-2 text-[#ff8a75] coc-slot">
                    <Icon name="labels/attacks" class="hidden size-4 sm:block" />{clan.atLimit} at limit
                </span>
            {/if}
        </span>
    </span>
    <TablerChevronRight
        class="hidden size-5 shrink-0 text-parchment/60 transition-[translate,color] duration-200 group-hover:translate-x-0.5 group-hover:text-white sm:block"
    />
</a>
