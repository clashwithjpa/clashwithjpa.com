<script lang="ts" module>
    import SolarShieldStar from "~icons/solar/shield-star-bold-duotone";
    import SolarUserId from "~icons/solar/user-id-bold-duotone";
    import SolarWidget2 from "~icons/solar/widget-2-bold-duotone";

    const TABS = [
        { key: "overview", label: "Overview", icon: SolarWidget2 },
        { key: "profile", label: "Profile", icon: SolarUserId },
        { key: "army", label: "Army", icon: SolarShieldStar },
    ] as const;

    let activeTab = $state<(typeof TABS)[number]["key"]>("overview");

    export type CocAccount = {
        id: number;
        cocAccountTag: string;
        name?: string | null;
        discordUserId?: string | null;
        isExternal?: boolean;
        warWeight?: number | null;
        currentClan?: string | null;
        townHall?: number | null;
        totalDonated?: number | null;
        totalReceived?: number | null;
        clanGames?: number | null;
        capitalGoldLooted?: number | null;
        capitalGoldContributed?: number | null;
        activityScore?: number | null;
        ownerName?: string | null;
        ownerImage?: string | null;
        ownerRole?: string | null;
    };
</script>

<script lang="ts">
    import AccountType from "#lib/components/AccountType.svelte";
    import GameStat from "#lib/components/GameStat.svelte";
    import GameTile from "#lib/components/GameTile.svelte";
    import CopyTag from "#lib/components/grid/CopyTag.svelte";
    import HeroTiles from "#lib/components/HeroTiles.svelte";
    import Avatar from "#lib/components/ui/Avatar.svelte";
    import Badge from "#lib/components/ui/Badge.svelte";
    import Button from "#lib/components/ui/Button.svelte";
    import Spinner from "#lib/components/ui/Spinner.svelte";
    import Tabs from "#lib/components/ui/Tabs.svelte";
    import { TONE_TEXT } from "#lib/components/ui/tones.js";
    import { townHallUrl } from "#lib/components/ui/TownHall.svelte";
    import type { Role } from "#lib/config/roles.js";
    import { cn } from "#lib/utils.js";
    import { builderHallUrl, clanLine, equipmentUrl, heroUrl, homeHeroes, lifetime, type Player } from "#lib/utils/game.js";
    import SolarAltArrowRight from "~icons/solar/alt-arrow-right-linear";
    import SolarSquareArrowRightUp from "~icons/solar/square-arrow-right-up-linear";

    let {
        account,
        player,
        playerLoading,
        onOpenOwner,
    }: {
        account: CocAccount;
        player: Player | null;
        playerLoading: boolean;
        onOpenOwner: (discordId: string) => Promise<void> | undefined;
    } = $props();

    type Stat = { icon: string; value: string; label: string };

    const ownerId = $derived(account.discordUserId);
    let openingOwner = $state(false);
    async function openOwner() {
        openingOwner = true;
        await onOpenOwner(ownerId!);
        openingOwner = false;
    }

    const heroes = $derived(homeHeroes(player));
    const fmt = (n: number | null | undefined) => (n != null ? n.toLocaleString() : "Unknown");

    const inGame = $derived<Stat[]>([
        {
            icon: player?.leagueTier?.iconUrls.small ?? "trophy",
            value: fmt(player?.trophies),
            label: player?.leagueTier?.name ?? "Trophies",
        },
        { icon: "star", value: fmt(player?.warStars), label: "War stars" },
        { icon: "labels/clan-war-league", value: fmt(lifetime(player, "War League Legend")), label: "CWL stars" },
        { icon: "labels/clan-games", value: fmt(lifetime(player, "Games Champion")), label: "Clan games points" },
        { icon: "labels/donations", value: fmt(player?.donations), label: "Season donated" },
        { icon: "labels/friendly", value: fmt(player?.donationsReceived), label: "Season received" },
        { icon: "labels/farming", value: fmt(lifetime(player, "Aggressive Capitalism")), label: "Capital gold looted" },
        { icon: "labels/clan-capital", value: fmt(player?.clanCapitalContributions), label: "Capital gold given" },
    ]);

    // The sheet leaves 0 for anything it doesn't know.
    const records = $derived([
        { label: "War weight", value: account.warWeight ? fmt(account.warWeight) : "Not set" },
        ...(
            [
                ["Activity score", account.activityScore],
                ["Total donated", account.totalDonated],
                ["Total received", account.totalReceived],
                ["Clan games", account.clanGames],
                ["Capital looted", account.capitalGoldLooted],
                ["Capital contributed", account.capitalGoldContributed],
            ] as const
        ).flatMap(([label, value]) => (value ? [{ label, value: fmt(value) }] : [])),
    ]);

    const profile = $derived<{ title: string; stats: Stat[] }[]>([
        {
            title: "Base",
            stats: [
                {
                    icon: townHallUrl(player?.townHallLevel ?? 1),
                    value: `TH ${player?.townHallLevel}`,
                    label: player?.townHallWeaponLevel ? `Weapon level ${player.townHallWeaponLevel}` : "Town Hall",
                },
                { icon: "star", value: fmt(player?.expLevel), label: "Experience level" },
                ...(!player || player.builderHallLevel
                    ? [
                          { icon: builderHallUrl(player?.builderHallLevel ?? 1), value: `BH ${player?.builderHallLevel}`, label: "Builder Hall" },
                          { icon: "labels/builder-base", value: fmt(player?.builderBaseTrophies), label: "Builder trophies" },
                      ]
                    : []),
            ],
        },
        {
            title: "This season",
            stats: [
                { icon: "labels/attacks", value: fmt(player?.attackWins), label: "Attack wins" },
                { icon: "labels/base-designing", value: fmt(player?.defenseWins), label: "Defense wins" },
            ],
        },
        {
            title: "All time",
            stats: [
                { icon: "trophy", value: fmt(player?.bestTrophies), label: "Best trophies" },
                { icon: "labels/trophy-pushing", value: fmt(player?.legendStatistics?.legendTrophies ?? 0), label: "Legend trophies" },
                { icon: "labels/competitive", value: fmt(lifetime(player, "Conqueror")), label: "Attacks won" },
                { icon: "labels/donations", value: fmt(lifetime(player, "Friend in Need")), label: "Troops donated" },
            ],
        },
    ]);
</script>

{#snippet statCard(title: string, stats: Stat[])}
    <section class="flex flex-col gap-2" aria-busy={playerLoading}>
        <h3 class="text-sm font-semibold text-taupe-50">{title}</h3>
        <dl class="grid grid-cols-2 gap-x-4 gap-y-3.5 rounded-2xl bg-taupe-800 p-3">
            {#each stats as stat, i (i)}
                <GameStat {...stat} loading={playerLoading} />
            {/each}
        </dl>
    </section>
{/snippet}

{#snippet message(text: string)}
    <p class="py-10 text-center text-sm text-taupe-400">{text}</p>
{/snippet}

<div class="flex flex-col gap-5">
    <div class="flex items-center justify-between gap-3">
        <div class="flex min-w-0 flex-wrap items-center gap-1.5">
            <AccountType external={account.isExternal} />
            {#if player}
                <Badge variant="ghost" content={clanLine(player)} icon={player.clan?.badgeUrls.small} iconSize="size-4" class="min-w-0 shrink" />
            {:else if playerLoading}
                <div class="h-5 w-32 skeleton rounded-lg"></div>
            {:else if account.currentClan}
                <Badge variant="ghost" content={account.currentClan} class="min-w-0 shrink" />
            {/if}
        </div>
        <Button
            size="sm"
            href="https://link.clashofclans.com/en/?action=OpenPlayerProfile&tag={encodeURIComponent(account.cocAccountTag)}"
            target="_blank"
            rel="noreferrer"
        >
            <SolarSquareArrowRightUp class="size-4" />Open in game
        </Button>
    </div>

    <Tabs label="Sections" options={[...TABS]} bind:value={activeTab} />

    {#if activeTab === "overview"}
        <section class="flex flex-col gap-2">
            <h3 class="text-sm font-semibold text-taupe-50">Owner</h3>
            <div
                class={cn(
                    "relative flex items-center gap-3 rounded-2xl bg-taupe-800 p-3 transition-colors duration-150",
                    ownerId && "hover:bg-taupe-700",
                )}
                data-avatar-host
            >
                {#if ownerId}
                    <button
                        type="button"
                        class="absolute inset-0 cursor-pointer rounded-2xl outline-none focus-visible:ring-2 focus-visible:ring-taupe-400/70"
                        aria-label="Manage {account.ownerName || 'the owner'}"
                        disabled={openingOwner}
                        onclick={openOwner}
                    ></button>
                {/if}
                <div class="pointer-events-none flex min-w-0 flex-1 items-center gap-3">
                    <Avatar src={account.ownerImage} discordId={ownerId} role={(account.ownerRole as Role) || "unverified"} size="sm" />
                    <div class="flex min-w-0 flex-col">
                        <span class="truncate text-sm font-medium text-taupe-100">{account.ownerName || "Unknown"}</span>
                        {#if ownerId}<CopyTag value={ownerId} class="pointer-events-auto relative w-fit max-w-full" />{/if}
                    </div>
                </div>
                {#if ownerId}
                    <span class="pointer-events-none grid size-5 shrink-0 place-items-center text-taupe-400">
                        {#if openingOwner}<Spinner class="size-4.5" />{:else}<SolarAltArrowRight class="size-4.5" />{/if}
                    </span>
                {/if}
            </div>
        </section>
        {#if player || playerLoading}
            {@render statCard("In game", inGame)}
        {:else}
            <p class="rounded-2xl bg-taupe-800 p-3 text-sm text-taupe-400">Couldn't load live data from Clash of Clans.</p>
        {/if}
        {#if heroes.length || playerLoading}
            <section class="flex flex-col gap-2">
                <h3 class="text-sm font-semibold text-taupe-50">Heroes</h3>
                {#if playerLoading}
                    <div class="flex gap-1.5">
                        {#each { length: 6 }, i (i)}<div class="h-13 w-10 skeleton rounded-xl"></div>{/each}
                    </div>
                {:else}
                    <HeroTiles {heroes} />
                {/if}
            </section>
        {/if}
        <section class="flex flex-col gap-2">
            <h3 class="text-sm font-semibold text-taupe-50">Staff records</h3>
            <dl class="grid grid-cols-2 gap-x-4 gap-y-3 rounded-2xl bg-taupe-800 p-3">
                {#each records as record, i (record.label)}
                    {const wide = $derived(i === 0 && records.length % 2 === 1)}
                    <div class={cn("flex min-w-0", wide ? "col-span-2 items-center justify-between gap-4" : "flex-col")}>
                        <dt class="truncate text-xs text-taupe-400">{record.label}</dt>
                        <dd class="truncate text-sm font-medium text-taupe-100 tabular-nums">{record.value}</dd>
                    </div>
                {/each}
            </dl>
        </section>
    {:else if !player && !playerLoading}
        {@render message("Couldn't load live data from Clash of Clans.")}
    {:else if activeTab === "profile"}
        {#each profile as group (group.title)}
            {@render statCard(group.title, group.stats)}
        {/each}
        {#if player?.clan}
            <!-- `player` is already null while this is removed, and props get read once more then. -->
            <section class="flex flex-col gap-2">
                <h3 class="text-sm font-semibold text-taupe-50">Clan</h3>
                <div class="flex items-center gap-3 rounded-2xl bg-taupe-800 p-3">
                    <img src={player.clan.badgeUrls.medium} alt="" class="size-10 shrink-0 object-contain" />
                    <div class="flex min-w-0 flex-1 flex-col">
                        <span class="truncate text-sm font-medium text-taupe-100">{player.clan.name}</span>
                        <span class="flex items-center gap-2 text-xs text-taupe-400">
                            <CopyTag value={player?.clan?.tag ?? ""} /> Level {player.clan.clanLevel}
                        </span>
                    </div>
                    {#if player.warPreference}
                        <Badge
                            variant={player?.warPreference === "in" ? "green" : "ghost"}
                            content={player?.warPreference === "in" ? "In for war" : "Out of war"}
                        />
                    {/if}
                </div>
            </section>
        {/if}
    {:else if playerLoading}
        <div class="flex flex-col gap-2" aria-busy="true">
            {#each { length: 5 }, i (i)}<div class="h-19 skeleton rounded-2xl"></div>{/each}
        </div>
    {:else if heroes.length === 0}
        {@render message("No heroes yet.")}
    {:else}
        <ul class="flex flex-col gap-2">
            {#each heroes as hero (hero.name)}
                {const maxed = $derived(hero.level === hero.maxLevel)}
                <li class="flex h-19 items-center gap-3 rounded-2xl bg-taupe-800 px-3">
                    <img
                        src={heroUrl(hero.name)}
                        alt=""
                        class="size-12 shrink-0 object-contain"
                        loading="lazy"
                        onerror={(e) => e.currentTarget.classList.add("invisible")}
                    />
                    <div class="flex min-w-0 flex-1 flex-col">
                        <span class="truncate text-sm font-medium text-taupe-100">{hero.name}</span>
                        <span class={cn("text-xs tabular-nums", maxed ? TONE_TEXT.green : "text-taupe-400")}>
                            {maxed ? `Level ${hero.level}, maxed` : `Level ${hero.level} of ${hero.maxLevel}`}
                        </span>
                    </div>
                    <div class="flex shrink-0 gap-1.5">
                        {#each hero.equipment ?? [] as item (item.name)}
                            <GameTile src={equipmentUrl(item.name)} name={item.name} level={item.level} maxLevel={item.maxLevel} />
                        {/each}
                    </div>
                </li>
            {/each}
        </ul>
    {/if}
</div>
