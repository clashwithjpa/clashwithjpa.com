<script lang="ts">
    import Select from "#lib/components/ui/Select.svelte";
    import Spinner from "#lib/components/ui/Spinner.svelte";
    import { TONE_TEXT } from "#lib/components/ui/tones.js";
    import { countMissed, fetchRoster } from "#lib/utils/roster.js";
    import RosterRow from "./RosterRow.svelte";

    let { tag, seasons, onOpenUser }: { tag: string; seasons: { id: number; name: string }[]; onOpenUser: (userId: string) => void } = $props();

    let picked = $derived(String(seasons[0].id));
</script>

<Select
    bind:value={picked}
    options={seasons.map(({ id, name }) => ({ value: String(id), label: name }))}
    aria-label="Season"
    triggerClass="bg-taupe-700"
/>
{#await fetchRoster(tag, Number(picked))}
    <div class="grid h-24 place-items-center" role="status" aria-label="Loading the roster"><Spinner /></div>
{:then roster}
    {#if roster.ok}
        {const members = $derived([...roster.members.values()])}
        {const missed = $derived(countMissed(members, roster.days))}
        <p class="flex justify-between pt-3 pb-1 font-medium tabular-nums">
            {members.length} players{#if missed}<span class={TONE_TEXT.red}>{missed} missed</span>{/if}
        </p>
        <ul class="-mx-3.5">
            {#each members as member (member.tag)}<RosterRow {member} days={roster.days} onOpen={onOpenUser} />{/each}
        </ul>
    {:else}
        <p class="pt-3 {TONE_TEXT.red}">Couldn't load this season</p>
    {/if}
{/await}
