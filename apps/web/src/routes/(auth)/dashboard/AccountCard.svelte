<script lang="ts">
    import AccountType from "#lib/components/AccountType.svelte";
    import GameStat from "#lib/components/GameStat.svelte";
    import HeroTiles from "#lib/components/HeroTiles.svelte";
    import ActionMenu from "#lib/components/ui/ActionMenu.svelte";
    import ConfirmationDialog from "#lib/components/ui/ConfirmationDialog.svelte";
    import TownHall from "#lib/components/ui/TownHall.svelte";
    import { toast } from "#lib/toast.js";
    import { cn, errorMessage } from "#lib/utils.js";
    import { builderHallUrl, clanLine, homeHeroes } from "#lib/utils/game.js";
    import { details } from "#lib/utils/names.js";
    import { getCocPlayer, setUserAccountExternal, type GetUserAccountsResponse } from "@repo/clashofclans-client";
    import SolarCopy from "~icons/solar/copy-linear";
    import SolarDangerCircle from "~icons/solar/danger-circle-bold-duotone";
    import SolarGlobal from "~icons/solar/global-bold-duotone";
    import SolarSquareArrowRightUp from "~icons/solar/square-arrow-right-up-linear";
    import AccountCardSkeleton from "./AccountCardSkeleton.svelte";

    let {
        account,
        onExternal,
    }: {
        account: GetUserAccountsResponse["data"]["accounts"][number];
        onExternal: () => void;
    } = $props();

    const tag = $derived(account.cocAccountTag);
    const player = $derived(getCocPlayer({ path: { tag } }).catch((error: unknown) => ({ data: undefined, error })));
    const nameOf = async () => (await player).data?.data.player.name ?? tag;

    let confirmOpen = $state(false);

    const actions = $derived([
        { value: "open" as const, label: "Open in game", icon: SolarSquareArrowRightUp },
        { value: "copy" as const, label: "Copy tag", icon: SolarCopy },
        ...(account.isExternal ? [] : [{ value: "external" as const, label: "Mark as external", icon: SolarGlobal }]),
    ]);

    function act(action: "open" | "copy" | "external") {
        if (action === "external") confirmOpen = true;
        else if (action === "copy") void copyTag();
        else window.open(`https://link.clashofclans.com/en/?action=OpenPlayerProfile&tag=${encodeURIComponent(tag)}`, "_blank", "noopener");
    }

    async function copyTag() {
        try {
            await navigator.clipboard.writeText(tag);
            const name = await nameOf();
            toast.success("Tag copied", { description: details(name !== tag && name, tag) });
        } catch {
            toast.error(`Couldn't copy ${tag}`);
        }
    }

    async function markExternal() {
        try {
            const resp = await setUserAccountExternal({ path: { id: account.id } });
            if (resp.data) {
                if (resp.data.data.account.isExternal) onExternal();
                toast.success(`${await nameOf()} is now an external account`, { description: "Only used for CWL" });
                return;
            }
            toast.error(`Couldn't mark ${await nameOf()} as external`, { description: errorMessage(resp.error) });
        } catch (e) {
            toast.error(`Couldn't mark ${await nameOf()} as external`, { description: errorMessage(e) });
        }
        return false;
    }
</script>

<article class={cn("@container relative rounded-2xl p-4", account.isExternal ? "bg-violet-500/15" : "bg-taupe-800")} aria-label={tag}>
    <div class="flex flex-wrap items-center gap-4">
        {#await player}
            <AccountCardSkeleton />
        {:then resp}
            {const info = $derived(resp.data?.data.player)}
            <div class="order-1 flex min-w-0 flex-1 basis-60 items-center gap-3">
                {#if info}
                    <TownHall level={info.townHallLevel} class="size-16" />
                {:else}
                    <div class="grid size-16 shrink-0 place-items-center text-taupe-500"><SolarDangerCircle class="size-9" /></div>
                {/if}
                <div class="min-w-0 flex-1">
                    <h3 class="truncate pr-8 font-semibold text-taupe-50 @2xl:pr-0">{info?.name ?? tag}</h3>
                    {#if info}
                        <div class="flex h-5 items-center gap-2">
                            <p class="truncate text-xs text-taupe-400"><span class="font-mono">{tag}</span> · TH {info.townHallLevel}</p>
                            {#if account.isExternal}<AccountType external />{/if}
                        </div>
                        <p class="mt-1 flex h-5 min-w-0 items-center gap-1.5 text-xs text-taupe-300">
                            {#if info.clan}<img src={info.clan.badgeUrls.small} alt="" class="size-5 shrink-0 object-contain" loading="lazy" />{/if}
                            <span class="truncate">
                                {clanLine(info)}
                            </span>
                        </p>
                    {:else}
                        <p class="text-xs text-taupe-400">{errorMessage(resp.error) ?? "Couldn't load this account from Clash of Clans"}</p>
                    {/if}
                </div>
            </div>
            {#if info}
                {const heroes = $derived(homeHeroes(info))}
                <dl class="order-2 grid w-full grid-cols-2 gap-3 @md:grid-cols-4 @2xl:order-3">
                    <GameStat
                        icon={info.leagueTier?.iconUrls.small ?? "trophy"}
                        value={info.trophies.toLocaleString()}
                        label={info.leagueTier?.name ?? "Trophies"}
                    />
                    <GameStat icon="star" value={info.warStars.toLocaleString()} label="War stars" />
                    <GameStat icon="labels/donations" value={info.donations.toLocaleString()} label="Donated" />
                    {#if info.builderHallLevel}
                        <GameStat icon={builderHallUrl(info.builderHallLevel)} value="BH {info.builderHallLevel}" label="Builder Hall" />
                    {/if}
                </dl>
                {#if heroes.length}
                    <HeroTiles {heroes} class="order-3 w-full @2xl:order-2 @2xl:w-auto @2xl:pr-10" />
                {/if}
            {/if}
        {/await}
    </div>
    <ActionMenu
        label="Actions for {tag}"
        items={actions}
        onSelect={act}
        class="absolute top-2 right-2 hover:bg-taupe-50/10 data-[state=open]:bg-taupe-50/10"
    />
</article>

<ConfirmationDialog
    bind:open={confirmOpen}
    title="Mark as external?"
    description="{tag} becomes an account you only bring for CWL. You can't undo this yourself, only staff can change it back."
    confirmText="Mark as external"
    onConfirm={markExternal}
/>
