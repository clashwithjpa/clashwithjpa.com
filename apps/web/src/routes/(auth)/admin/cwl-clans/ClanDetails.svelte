<script lang="ts">
    import PlayerRow from "#lib/components/cwl/PlayerRow.svelte";
    import { WAR_DAYS_NOTE } from "#lib/components/cwl/WarDays.svelte";
    import Button from "#lib/components/ui/Button.svelte";
    import ConfirmationDialog from "#lib/components/ui/ConfirmationDialog.svelte";
    import Dialog from "#lib/components/ui/Dialog.svelte";
    import Disclosure from "#lib/components/ui/Disclosure.svelte";
    import InfoTip from "#lib/components/ui/InfoTip.svelte";
    import Spinner from "#lib/components/ui/Spinner.svelte";
    import { TONE_TEXT, type Tone } from "#lib/components/ui/tones.js";
    import { jobs } from "#lib/jobs.svelte.js";
    import { cn, formatRelativeTime } from "#lib/utils.js";
    import { normalizeTag } from "#lib/utils/game.js";
    import { countMissed, type Roster, type RosterMember } from "#lib/utils/roster.js";
    import { RadioGroup } from "@ark-ui/svelte/radio-group";
    import type { Snippet } from "svelte";
    import SolarCheckCircle from "~icons/solar/check-circle-bold-duotone";
    import SolarPlain from "~icons/solar/plain-bold-duotone";
    import SolarRefresh from "~icons/solar/refresh-linear";
    import SolarTrashBinTrash from "~icons/solar/trash-bin-trash-bold-duotone";
    import ClanLeader from "./ClanLeader.svelte";
    import { compareRoster, dmKey, type CwlClan } from "./clans";
    import JoinStatus from "./JoinStatus.svelte";
    import PastRoster from "./PastRoster.svelte";
    import RosterRow from "./RosterRow.svelte";

    let {
        clan,
        clans,
        roster,
        removing,
        checking,
        onRefresh,
        onDm,
        onOpenUser,
        onRemove,
    }: {
        clan: CwlClan;
        clans: CwlClan[];
        roster: Roster | undefined;
        removing: boolean;
        checking: boolean;
        onRefresh: () => void;
        onDm: (again: boolean, player?: CwlClan["placed"][number]) => void;
        onOpenUser: (userId: string) => void;
        onRemove: () => void;
    } = $props();

    const status = $derived(compareRoster(clan, roster));
    const placedIn = $derived(new Map(clans.flatMap((c) => c.placed.map((p) => [normalizeTag(p.tag), c.cocClanName] as const))));
    const days = $derived(roster?.ok ? roster.days : []);
    const inCwl = $derived.by(() => {
        if (!roster?.ok || !status?.started) return [];
        const members = new Set(status.joined.map((p) => roster.members.get(normalizeTag(p.tag))!));
        return [...members].sort((a, b) => countMissed([b], days) - countMissed([a], days));
    });
    const past = $derived(roster?.ok ? roster.past : []);
    const missingPeople = $derived(new Set(status?.missing.map((p) => p.owner.discordId)));
    const waiting = $derived(new Set(status?.missing.filter((p) => !p.dmAt).map((p) => p.owner.discordId)));
    const people = (n: number) => (n === 1 ? "1 person" : `${n} people`);
    let dmTo = $state<string | null>("new");
    const dmingAll = $derived(jobs.running(dmKey(clan.cocClanTag)));

    let resendTo = $state.raw<CwlClan["placed"][number] | null>(null);
    let resendOpen = $state(false);
    function askAgain(player: CwlClan["placed"][number]) {
        resendTo = player;
        resendOpen = true;
    }

    const placedNote = (tag: string) => (placedIn.has(tag) ? `Placed in ${placedIn.get(tag)}` : "Not placed in any clan");
    const lastSeen = (player: CwlClan["placed"][number]) => (player.lastClan ? `Last seen in ${player.lastClan}` : player.tag);
</script>

{#snippet section(title: string, tone: Tone, count: number, rows: Snippet, action?: Snippet, note?: string)}
    {#if count}
        <section aria-label={title} class="@container overflow-hidden rounded-2xl bg-taupe-800">
            <div class="flex items-center justify-between gap-2 px-4 pt-3 pb-1.5">
                <h3 class={cn("flex items-center gap-2 text-sm font-semibold", !action && "flex-1 justify-between", TONE_TEXT[tone])}>
                    <span class="flex items-center">
                        {title}{#if note}<InfoTip {note} label="About {title}" class="-my-1" />{/if}
                    </span>
                    <span class="tabular-nums">{count}</span>
                </h3>
                {@render action?.()}
            </div>
            <ul class="pb-1.5">{@render rows()}</ul>
        </section>
    {/if}
{/snippet}

<!-- Not keyed by tag: one linked twice, with O and with 0, arrives as the same tag. -->
{#snippet missing()}
    {#each status?.missing ?? [] as player (player)}
        {const sending = $derived(jobs.running(dmKey(clan.cocClanTag, player.owner.discordId)))}
        <li class="flex items-center pr-2.5 transition-colors duration-200 hover:bg-taupe-700/40">
            <PlayerRow {...player} note={lastSeen(player)} onOpen={onOpenUser} class="min-w-0 flex-1 pr-2 hover:bg-transparent" />
            {#if player.dmAt}
                <Button
                    size="icon"
                    variant="ghost"
                    class={TONE_TEXT.green}
                    tooltip="DM sent {formatRelativeTime(player.dmAt)}. Click to send another"
                    disabled={sending || dmingAll}
                    onclick={() => askAgain(player)}
                >
                    {#if sending}<Spinner />{:else}<SolarCheckCircle />{/if}
                </Button>
            {:else}
                <Button
                    size="icon"
                    variant="ghost"
                    tooltip="Send {player.owner.name} a DM"
                    disabled={sending || dmingAll}
                    onclick={() => onDm(false, player)}
                >
                    {#if sending}<Spinner />{:else}<SolarPlain />{/if}
                </Button>
            {/if}
        </li>
    {/each}
{/snippet}
{#snippet dmAllButton()}
    <Button size="sm" class="bg-taupe-700 hover:bg-taupe-600" disabled={dmingAll} onclick={() => (dmTo = waiting.size ? "new" : "all")}>
        {#if dmingAll}<Spinner class="size-4" />{:else}<SolarPlain class="size-4" />{/if}DM all
    </Button>
{/snippet}
{#snippet dmAll()}
    {const alreadySent = $derived(missingPeople.size - waiting.size)}
    <Dialog
        trigger={dmAllButton}
        title="DM everyone missing?"
        description={!alreadySent
            ? `The bot sends one DM to ${people(missingPeople.size)} about joining ${clan.cocClanName}. It doesn't repeat.`
            : waiting.size
              ? `${people(alreadySent)} already got one about joining ${clan.cocClanName}.`
              : `${alreadySent === 1 ? "The 1 person missing" : `All ${alreadySent} people missing`} already got one. This sends another.`}
        confirmText={waiting.size ? "Send" : "Send again"}
        onConfirm={() => onDm(dmTo === "all")}
    >
        {#if alreadySent && waiting.size}
            <RadioGroup.Root bind:value={dmTo} aria-label="Who gets a DM" class="flex flex-col gap-2">
                {@render choice("new", "Skip those who got one", waiting.size)}
                {@render choice("all", "Send to everyone again", missingPeople.size)}
            </RadioGroup.Root>
        {/if}
    </Dialog>
{/snippet}
{#snippet choice(value: string, label: string, count: number)}
    <RadioGroup.Item
        {value}
        class="relative flex min-h-12 cursor-pointer items-center gap-3 rounded-2xl bg-taupe-800 px-4 text-sm transition-colors duration-200 hover:bg-taupe-700 data-focus-visible:ring-2 data-focus-visible:ring-taupe-400/70 data-[state=checked]:bg-taupe-700"
    >
        <RadioGroup.ItemControl
            class="grid size-5 shrink-0 place-items-center rounded-full bg-taupe-950/60 after:size-2.5 after:scale-0 after:rounded-full after:bg-emerald-500 after:transition-transform after:duration-200 data-[state=checked]:after:scale-100"
        />
        <RadioGroup.ItemText class="flex-1 font-medium text-taupe-100">{label}</RadioGroup.ItemText>
        <span class="text-xs text-taupe-400 tabular-nums">{people(count)}</span>
        <RadioGroup.ItemHiddenInput />
    </RadioGroup.Item>
{/snippet}
{#snippet notInCwl()}
    {#each status?.missing ?? [] as player (player)}
        <li><PlayerRow {...player} note={lastSeen(player)} onOpen={onOpenUser} /></li>
    {/each}
{/snippet}
{#snippet rosterRows(members: RosterMember[], notes = false)}
    {#each members as member (member.tag)}
        <RosterRow {member} {days} note={notes ? placedNote(member.tag) : undefined} onOpen={onOpenUser} />
    {/each}
{/snippet}
{#snippet extraInCwl()}{@render rosterRows(status?.extra ?? [], true)}{/snippet}
{#snippet playing()}{@render rosterRows(inCwl)}{/snippet}
{#snippet missed()}
    {const count = $derived(countMissed(inCwl, days))}
    {#if count}<span class="text-sm font-semibold {TONE_TEXT.red}">{count} {count === 1 ? "attack" : "attacks"} missed</span>{/if}
{/snippet}
{#snippet extra()}
    {#each status?.extra ?? [] as player (player.tag)}
        <li><PlayerRow {...player} note={placedNote(player.tag)} onOpen={onOpenUser} /></li>
    {/each}
{/snippet}
{#snippet joined()}
    {#each status?.joined ?? [] as player (player)}
        <li><PlayerRow {...player} note={player.tag} onOpen={onOpenUser} /></li>
    {/each}
{/snippet}
{#snippet placed()}
    {#each clan.placed as player (player)}
        <li><PlayerRow {...player} note={lastSeen(player)} onOpen={onOpenUser} /></li>
    {/each}
{/snippet}

<ConfirmationDialog
    bind:open={resendOpen}
    title="Send another DM?"
    description={resendTo?.dmAt ? `${resendTo.owner.name} got one ${formatRelativeTime(resendTo.dmAt)} about joining ${clan.cocClanName}.` : ""}
    confirmText="Send again"
    onConfirm={() => resendTo && onDm(true, resendTo)}
/>

<div class="flex flex-col gap-3">
    <div class="flex flex-col gap-3 overflow-hidden rounded-2xl bg-taupe-800 p-4">
        {#if clan.placed.length}
            <div class="flex items-center justify-between">
                <p class="flex items-baseline gap-1.5 text-sm text-taupe-400">
                    <span class="text-2xl leading-none font-bold text-taupe-50 tabular-nums">{clan.placed.length}</span>placed
                </p>
                <Button size="icon" variant="ghost" class="-my-1.5 -mr-1.5" tooltip="Check again" disabled={checking} onclick={onRefresh}>
                    {#if checking}<Spinner />{:else}<SolarRefresh />{/if}
                </Button>
            </div>
            <JoinStatus {clan} {roster} onRetry={onRefresh} />
        {:else}
            <p class="text-sm text-taupe-400">Nobody placed yet</p>
        {/if}
        <ClanLeader {clan} />
    </div>

    {#if status?.started}
        {@render section(
            "Not in CWL",
            "amber",
            status.missing.length,
            notInCwl,
            undefined,
            "Placed here, but not signed up in the game. Sign-up is over, so they can't be added this season.",
        )}
        {@render section("Extra", "blue", status.extra.length, extraInCwl, undefined, "Signed up for this clan's CWL, but not placed here.")}
        {@render section("In CWL", "green", inCwl.length, playing, missed, WAR_DAYS_NOTE)}
    {:else if status}
        {@render section("Missing", "amber", status.missing.length, missing, dmAll)}
        {@render section("Extra", "blue", status.extra.length, extra)}
        {@render section("Joined", "green", status.joined.length, joined)}
    {:else}
        {@render section("Placed", "ghost", clan.placed.length, placed)}
    {/if}

    {#if past.length}
        <Disclosure>
            {#snippet label()}Past CWL rosters{/snippet}
            <PastRoster tag={clan.cocClanTag} seasons={past} {onOpenUser} />
        </Disclosure>
    {/if}

    <ConfirmationDialog
        title="Remove CWL Clan"
        description={`Removing ${clan.cocClanName} (${clan.cocClanTag}) will also delete any CWL applications assigned to it for the season. This cannot be undone.`}
        confirmText="Remove"
        onConfirm={onRemove}
    >
        <Button variant="danger" class="w-full" disabled={removing}>
            {#if removing}<Spinner class="size-4.5" />{:else}<SolarTrashBinTrash class="size-4.5" />{/if}Remove clan
        </Button>
    </ConfirmationDialog>
</div>
