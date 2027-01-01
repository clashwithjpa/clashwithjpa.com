<script lang="ts" module>
    import type { MemberWars } from "#lib/utils/roster.js";

    export type ExtraMember = {
        tag: string;
        name: string;
        townHall: number;
        application?: Application;
        otherClan?: string;
        wars?: MemberWars;
    };

    export type LinkedAccount = CocAccount & { name: string; ownerUserId?: string | null };
</script>

<script lang="ts">
    import type { CocAccount } from "#lib/components/CocAccountSidebar.svelte";
    import WarDays, { WAR_DAYS_NOTE } from "#lib/components/cwl/WarDays.svelte";
    import CopyTag from "#lib/components/grid/CopyTag.svelte";
    import OpenDetails from "#lib/components/grid/OpenDetails.svelte";
    import Avatar from "#lib/components/ui/Avatar.svelte";
    import Button from "#lib/components/ui/Button.svelte";
    import InfoTip from "#lib/components/ui/InfoTip.svelte";
    import Spinner from "#lib/components/ui/Spinner.svelte";
    import { TONE_TEXT } from "#lib/components/ui/tones.js";
    import TownHall from "#lib/components/ui/TownHall.svelte";
    import type { Role } from "#lib/config/roles.js";
    import { normalizeTag } from "#lib/utils/game.js";
    import { getAdminCocAccounts } from "@repo/clashofclans-client";
    import { untrack } from "svelte";
    import SolarCheck from "~icons/solar/check-linear";
    import SolarRefresh from "~icons/solar/refresh-linear";
    import SolarUserPlusRounded from "~icons/solar/user-plus-rounded-bold-duotone";
    import { accountOf, type Application } from "./applications";

    let {
        members,
        started = false,
        search = "",
        onOpen,
        onRegister,
        onAssign,
    }: {
        members: ExtraMember[];
        started?: boolean;
        search?: string;
        onOpen: (account: LinkedAccount) => void;
        onRegister: (account: LinkedAccount) => void;
        onAssign: (application: Application) => Promise<unknown>;
    } = $props();

    // `null` means the lookup ran and nobody has linked that account.
    let linked = $state.raw<Record<string, Omit<LinkedAccount, "name"> | null>>({});
    let failed = $state(false);
    let assigning = $state<string | null>(null);

    const title = $derived(started ? "Also in this CWL" : "Also in this clan");
    const unknown = $derived(members.filter((m) => !m.application && !(m.tag in linked)).map((m) => m.tag));
    const rows = $derived.by(() => {
        const wanted = search.trim().toLowerCase();
        return members
            .map((member) => {
                const account: Omit<LinkedAccount, "name"> | null | undefined = member.application
                    ? accountOf(member.application)
                    : linked[member.tag];
                return { ...member, account: account && { ...account, name: member.name }, nickname: member.application?.discordNickname };
            })
            .filter(({ name, tag, account, nickname }) =>
                [name, tag, account?.ownerName, account?.discordUserId, nickname].some((text) => text?.toLowerCase().includes(wanted)),
            );
    });

    async function assign(tag: string, application: Application) {
        assigning = tag;
        await onAssign(application);
        assigning = null;
    }

    async function lookUp(tags: string[]) {
        failed = false;
        try {
            const resp = await getAdminCocAccounts({ query: { tags: tags.join(","), limit: 200 } });
            if (!resp.data) throw new Error();
            const found = Object.fromEntries(resp.data.data.accounts.map((account) => [normalizeTag(account.cocAccountTag), account]));
            linked = { ...linked, ...Object.fromEntries(tags.map((tag) => [tag, found[tag] ?? null])) };
        } catch {
            failed = true;
        }
    }

    const unknownKey = $derived(unknown.join(","));
    $effect(() => {
        if (unknownKey) untrack(() => lookUp(unknown));
    });
</script>

{#if rows.length > 0}
    <section aria-label={title} class="flex flex-col gap-3 p-4 pt-6 lg:px-6">
        <div class="flex flex-wrap items-center gap-x-3 gap-y-1">
            <div>
                <h2 class="flex items-center gap-1.5 font-semibold text-taupe-50">
                    {title} <span class="font-normal text-taupe-400">{rows.length}</span>
                    {#if started}<InfoTip note={WAR_DAYS_NOTE} label="About the boxes" class="-my-1" />{/if}
                </h2>
                <p class="text-xs text-taupe-400">
                    {started ? "Signed up for this clan's CWL in the game" : "In this clan in the game"}, but not assigned to it here.
                </p>
            </div>
            {#if failed}
                <Button size="sm" class="ml-auto" onclick={() => lookUp(unknown)}><SolarRefresh class="size-4" />Load linked members</Button>
            {/if}
        </div>
        <ul class="grid grid-cols-[repeat(auto-fill,minmax(min(100%,19rem),1fr))] gap-2">
            {#each rows as { tag, name, townHall, application, otherClan, account, wars } (tag)}
                <li class="flex min-w-0 flex-col gap-2.5 rounded-2xl bg-taupe-900 p-3" data-avatar-host>
                    <div class="flex min-w-0 items-center gap-3">
                        <div class="shrink-0" data-tip="Town Hall {townHall}"><TownHall level={townHall} class="size-9" /></div>
                        <div class="flex min-w-0 flex-1 flex-col">
                            <span class="truncate text-sm font-medium text-taupe-100">{name}</span>
                            <CopyTag value={tag} />
                        </div>
                        {#if account?.id}<OpenDetails label="View {name}" onclick={() => onOpen(account)} />{/if}
                    </div>
                    <div class="flex h-9 min-w-0 items-center gap-2.5">
                        {#if account}
                            <Avatar
                                src={account.ownerImage ?? null}
                                discordId={account.discordUserId}
                                role={(account.ownerRole as Role) || "unverified"}
                                size="xs"
                            />
                        {:else if account === undefined && !failed}
                            <span class="size-8 shrink-0 skeleton rounded-full"></span>
                        {/if}
                        <div class="flex min-w-0 flex-1 flex-col text-xs">
                            {#if account}
                                <span class="truncate font-medium text-taupe-200">{account.ownerName || "Unknown"}</span>
                                {#if otherClan}
                                    <span class="truncate {TONE_TEXT.blue}">Assigned to {otherClan}</span>
                                {:else if application}
                                    <span class="truncate {TONE_TEXT.amber}">Applied, no clan assigned yet</span>
                                {:else}
                                    <span class="truncate {TONE_TEXT.amber}">Hasn't applied for CWL</span>
                                {/if}
                            {:else if account === null}
                                <span class="truncate font-medium text-taupe-200">Not linked to any member</span>
                                <span class="truncate text-taupe-400">They have to link it before applying</span>
                            {:else if failed}
                                <span class="truncate font-medium text-taupe-200">Couldn't check who this is</span>
                                <span class="truncate {TONE_TEXT.amber}">Hasn't applied for CWL</span>
                            {:else}
                                <span class="my-0.5 h-3 w-24 skeleton"></span>
                                <span class="my-0.5 h-3 w-32 skeleton"></span>
                            {/if}
                        </div>
                        {#if !application && account?.ownerUserId}
                            <Button size="sm" variant="success" onclick={() => onRegister({ ...account, townHall })}>
                                <SolarUserPlusRounded class="size-4" />Register
                            </Button>
                        {:else if application && !otherClan}
                            <Button size="sm" variant="success" disabled={assigning !== null} onclick={() => assign(tag, application)}>
                                {#if assigning === tag}<Spinner class="size-4" />{:else}<SolarCheck class="size-4" />{/if}Assign here
                            </Button>
                        {/if}
                    </div>
                    {#if wars}<WarDays {...wars} />{/if}
                </li>
            {/each}
        </ul>
    </section>
{/if}
