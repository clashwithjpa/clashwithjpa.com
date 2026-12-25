<script lang="ts">
    import CopyTag from "#lib/components/grid/CopyTag.svelte";
    import Avatar from "#lib/components/ui/Avatar.svelte";
    import Button from "#lib/components/ui/Button.svelte";
    import HoverCard from "#lib/components/ui/HoverCard.svelte";
    import { TONE_TEXT } from "#lib/components/ui/tones.js";
    import TownHall, { townHallUrl } from "#lib/components/ui/TownHall.svelte";
    import type { AuditEntity, AuditResolver } from "#lib/config/auditLog.js";
    import { defaultAvatar, discordImage } from "#lib/discord/avatar.js";
    import { toast } from "#lib/toast.js";
    import { cn } from "#lib/utils.js";
    import SimpleIconsDiscord from "~icons/simple-icons/discord";
    import SolarCalendar from "~icons/solar/calendar-bold-duotone";
    import SolarCopy from "~icons/solar/copy-linear";
    import SolarCupStar from "~icons/solar/cup-star-bold-duotone";
    import SolarGhost from "~icons/solar/ghost-bold-duotone";
    import SolarHashtag from "~icons/solar/hashtag-linear";
    import SolarKey from "~icons/solar/key-bold-duotone";
    import SolarShieldMinimalistic from "~icons/solar/shield-minimalistic-bold-duotone";
    import SolarSquareArrowRightUp from "~icons/solar/square-arrow-right-up-linear";
    import SolarUserId from "~icons/solar/user-id-bold-duotone";
    import SolarUserRounded from "~icons/solar/user-rounded-bold-duotone";
    import { getManageUser } from "./manageUser";

    let {
        entity,
        resolver,
        fallback = null,
        nameOnly = false,
    }: {
        entity: AuditEntity;
        resolver: AuditResolver;
        fallback?: string | null;
        nameOnly?: boolean;
    } = $props();

    const manageUser = getManageUser();
    const resolved = $derived(resolver.entity(entity, fallback));
    const INLINE_ICONS = {
        clan: SolarShieldMinimalistic,
        cwl_clan: SolarCupStar,
        cwl_season: SolarCalendar,
        api_key: SolarKey,
        discord_channel: SolarHashtag,
        coc_account: SolarUserRounded,
        user: SolarUserRounded,
    } as const;
    const InlineIcon = $derived(INLINE_ICONS[resolved.type]);
    const th = $derived(resolved.account?.townHall ?? null);
    let thFailed = $state(false);
    let brokenAvatar = $state<string | null>(null);

    const owner = $derived(resolved.account?.ownerDiscordId ? resolver.user(null, resolved.account.ownerDiscordId) : null);

    async function copy(value: string, label: string) {
        try {
            await navigator.clipboard.writeText(value);
            toast.success(`${label} copied`, { description: value });
        } catch {
            toast.error(`Couldn't copy ${value}`);
        }
    }
</script>

{#snippet copyRow(label: string, value: string | null | undefined)}
    {#if value}
        <button
            type="button"
            class="group flex w-full cursor-pointer items-center gap-2 rounded-xl px-2 py-1.5 text-left transition-colors duration-200 hover:bg-taupe-700"
            onclick={() => copy(value, label)}
        >
            <span class="shrink-0 text-xs text-taupe-400">{label}</span>
            <span class="truncate font-mono text-xs text-taupe-200">{value}</span>
            <SolarCopy
                class="size-3 shrink-0 text-taupe-500 opacity-0 transition-opacity duration-200 group-hover:opacity-100 group-focus-visible:opacity-100"
            />
        </button>
    {/if}
{/snippet}

{#snippet linkButton(href: string, label: string, Icon: typeof SolarSquareArrowRightUp)}
    <Button size="sm" class="bg-taupe-700 hover:bg-taupe-600" {href} target="_blank" rel="noopener noreferrer">
        <Icon class="size-3.5" />{label}
    </Button>
{/snippet}

<HoverCard placement="top" maxWidth="max-w-72" class="inline p-0 align-baseline" contentClass="w-64">
    {#snippet trigger()}
        <!-- Inline elements only: this sits inside the hover card's <button> trigger, mid-sentence. -->
        <span class="whitespace-nowrap">
            {#if nameOnly}{:else if resolved.user && !resolved.user.ghost}<img
                    src={resolved.user.image && resolved.user.image !== brokenAvatar
                        ? discordImage(resolved.user.image, 16).still
                        : defaultAvatar(resolved.user.discordId)}
                    alt=""
                    class="mr-1 inline size-4 rounded-full align-[-3px]"
                    loading="lazy"
                    onerror={() => (brokenAvatar = resolved.user?.image ?? null)}
                />{:else if resolved.user}<SolarGhost class="mr-1 inline size-4 align-[-3px] text-taupe-500" />{:else if th && !thFailed}<img
                    src={townHallUrl(th)}
                    alt=""
                    class="mr-0.5 inline size-4.5 object-contain align-[-4px]"
                    loading="lazy"
                    onerror={() => (thFailed = true)}
                />{:else}<InlineIcon
                    class="mr-0.5 inline size-3.5 align-[-2px] {TONE_TEXT[resolved.type === 'api_key' && !resolved.gone ? 'green' : 'ghost']}"
                />{/if}<span
                class={cn(
                    "font-medium text-taupe-50 decoration-taupe-500 underline-offset-2 hover:underline",
                    resolved.gone && "font-medium text-taupe-400 italic",
                )}
            >
                {resolved.name}
            </span>
        </span>
    {/snippet}

    {#snippet children(close)}
        <div class="flex flex-col gap-3">
            {#if resolved.user}
                {const u = $derived(resolved.user)}
                <div class="flex items-center gap-3" data-avatar-host>
                    <Avatar src={u.image} discordId={u.discordId} role={u.role} ghost={u.ghost} size="sm" />
                    <div class="flex min-w-0 flex-col gap-0.5">
                        <span class="truncate text-sm font-medium text-taupe-100">{u.name}</span>
                        {#if u.ghost}
                            <span class="text-xs text-taupe-400">This user no longer exists</span>
                        {:else if u.discordId}
                            <CopyTag value={u.discordId} />
                        {/if}
                    </div>
                </div>
                {#if !u.ghost}
                    <div class="flex gap-2 *:flex-1">
                        {#if resolved.id}
                            <Button
                                size="sm"
                                class="bg-taupe-700 hover:bg-taupe-600"
                                onclick={() => {
                                    close();
                                    manageUser(resolved.id!);
                                }}
                            >
                                <SolarUserId class="size-4" />Manage
                            </Button>
                        {/if}
                        {#if u.discordId}{@render linkButton(`https://discord.com/users/${u.discordId}`, "Discord", SimpleIconsDiscord)}{/if}
                    </div>
                {/if}
            {:else if resolved.type === "coc_account"}
                {const a = $derived(resolved.account)}
                <div class="flex items-center gap-3">
                    {#if a?.townHall}
                        <TownHall level={a.townHall} class="size-10 shrink-0" />
                    {/if}
                    <div class="flex min-w-0 flex-col">
                        {#if resolved.id && resolved.name === resolved.id}
                            <button
                                type="button"
                                class="group flex min-w-0 cursor-pointer items-center gap-1.5 rounded-lg text-left transition-colors duration-200 hover:bg-taupe-700"
                                onclick={() => copy(resolved.id!, "Tag")}
                            >
                                <span class="truncate font-mono text-sm font-medium text-taupe-100">{resolved.name}</span>
                                <SolarCopy
                                    class="size-3 shrink-0 text-taupe-500 opacity-0 transition-opacity duration-200 group-hover:opacity-100 group-focus-visible:opacity-100"
                                />
                            </button>
                        {:else}
                            <span class="truncate text-sm font-medium text-taupe-100">{resolved.name}</span>
                        {/if}
                        <span class="text-xs text-taupe-400">
                            {a?.townHall ? `Town Hall ${a.townHall}` : "Clash of Clans account"}{a?.linked ? "" : " · no longer linked"}
                        </span>
                    </div>
                </div>
                {#if resolved.name !== resolved.id}
                    <div class="-mx-2">{@render copyRow("Tag", resolved.id)}</div>
                {/if}
                {#if owner}
                    <div class="flex items-center gap-2 text-xs text-taupe-400" data-avatar-host>
                        Owned by
                        <Avatar src={owner.image} discordId={owner.discordId} role={owner.role} ghost={owner.ghost} size="xs" class="size-6" />
                        <span class="truncate font-medium text-taupe-200">{owner.name}</span>
                    </div>
                {/if}
                {#if resolved.id}
                    {@render linkButton(
                        `https://link.clashofclans.com/en/?action=OpenPlayerProfile&tag=${encodeURIComponent(resolved.id)}`,
                        "Open in game",
                        SolarSquareArrowRightUp,
                    )}
                {/if}
            {:else}
                <div class="flex flex-col">
                    <span class="truncate text-sm font-medium text-taupe-100">{resolved.name}</span>
                    <span class="truncate text-xs text-taupe-400">{resolved.gone ? "No longer exists" : resolved.detail}</span>
                </div>
                {#if resolved.type === "clan" || resolved.type === "cwl_clan"}
                    <div class="-mx-2">{@render copyRow("Tag", resolved.id)}</div>
                {/if}
            {/if}
        </div>
    {/snippet}
</HoverCard>
