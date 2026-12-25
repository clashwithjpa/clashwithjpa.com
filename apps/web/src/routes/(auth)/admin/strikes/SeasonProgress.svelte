<script lang="ts">
    import EmptyState from "#lib/components/ui/EmptyState.svelte";
    import Input from "#lib/components/ui/Input.svelte";
    import { rowTone, TABLE, TABLE_HEAD, TABLE_ROW } from "#lib/components/ui/table/card.js";
    import Tabs from "#lib/components/ui/Tabs.svelte";
    import { TONE_TEXT } from "#lib/components/ui/tones.js";
    import { cn, formatRelativeTime, formatTimeLeft } from "#lib/utils.js";
    import SolarFlag2 from "~icons/solar/flag-2-bold-duotone";
    import SolarHourglass from "~icons/solar/hourglass-line-bold-duotone";
    import SolarShieldCheck from "~icons/solar/shield-check-bold-duotone";
    import PlayerName from "./PlayerName.svelte";
    import { plural, type Board, type SeasonMember } from "./strikes";

    let { season, half = $bindable(), picked = $bindable() }: { season: Board["season"]; half: boolean; picked: string[] } = $props();

    const target = $derived({
        donations: half ? Math.ceil(season.donations / 2) : season.donations,
        attacks: half ? Math.ceil(season.attacks / 2) : season.attacks,
    });
    const isBehind = (m: SeasonMember) => m.donations < target.donations || (m.attacks !== null && m.attacks < target.attacks);
    const behind = $derived(season.members.filter(isBehind));
    const chosen = $derived(behind.filter((m) => picked.includes(m.tag)));

    const toggle = (tag: string) => (picked = picked.includes(tag) ? picked.filter((t) => t !== tag) : [...picked, tag]);
    const all = $derived(behind.length > 0 && chosen.length === behind.length);
</script>

{#snippet meter(label: string, value: number, goal: number)}
    {const done = $derived(value >= goal)}
    <span class="flex items-center gap-2 text-xs">
        <span class="h-1.5 min-w-10 flex-1 overflow-hidden rounded-full bg-taupe-700">
            <span
                class={cn("block h-full rounded-full", done ? "bg-emerald-500" : "bg-amber-400")}
                style:width="{Math.min(100, (value / goal) * 100)}%"
            ></span>
        </span>
        <span class="shrink-0 text-right text-taupe-400 tabular-nums @2xl:w-40">
            <span class={cn("font-medium", TONE_TEXT[done ? "green" : "amber"])}>{value.toLocaleString()}</span> / {goal.toLocaleString()}
            {label}
        </span>
    </span>
{/snippet}

{#if !season.asOf}
    <EmptyState
        icon={SolarHourglass}
        title="Still counting"
        text="Donations and attacks are read from the game every half hour. Check back in a bit."
    />
{:else}
    <div class="flex flex-col gap-3">
        <div class="flex flex-col gap-3 sm:flex-row sm:items-center">
            <p class="min-w-0 flex-1 text-sm text-taupe-300">
                Season ends <span class="font-medium text-taupe-50">{formatTimeLeft(season.endsAt)}</span>.
                <span class="text-taupe-400">Received donations count too. Updated {formatRelativeTime(season.asOf)}.</span>
            </p>
            <Tabs
                label="Compare with"
                options={[
                    { key: "half", label: "Half way", icon: SolarHourglass },
                    { key: "full", label: "Full season", icon: SolarFlag2 },
                ]}
                bind:value={() => (half ? "half" : "full"), (value) => (half = value === "half")}
                class="sm:w-64"
            />
        </div>
        {#if !behind.length}
            <EmptyState icon={SolarShieldCheck} tone="green" title="Everyone's on track" text="All members have reached this target." />
        {:else}
            <section class={TABLE}>
                <label class={cn(TABLE_HEAD, "cursor-pointer text-sm font-semibold text-taupe-50")}>
                    <Input
                        type="checkbox"
                        checked={all}
                        indeterminate={chosen.length > 0 && !all}
                        onchange={() => (picked = all ? [] : behind.map((m) => m.tag))}
                    />
                    {plural(behind.length, "member")} behind
                </label>
                <ul>
                    {#each behind as member (member.tag)}
                        {const on = $derived(picked.includes(member.tag))}
                        <li data-avatar-host>
                            <label class={cn(TABLE_ROW, "cursor-pointer flex-col items-stretch gap-1 @2xl:flex-row @2xl:items-center", rowTone(on))}>
                                <span class="flex min-w-0 flex-1 items-center gap-2.5 @2xl:gap-4">
                                    <Input type="checkbox" checked={on} onchange={() => toggle(member.tag)} />
                                    <PlayerName player={member}>
                                        {#if member.isNew}<span class="text-xs text-taupe-400">Joined in the second half of the season</span>{/if}
                                    </PlayerName>
                                </span>
                                <span class="flex flex-col gap-1 pl-18 @2xl:w-96 @2xl:pl-0">
                                    {@render meter("donations", member.donations, target.donations)}
                                    {#if member.attacks !== null && target.attacks}{@render meter("attacks", member.attacks, target.attacks)}{/if}
                                </span>
                            </label>
                        </li>
                    {/each}
                </ul>
            </section>
        {/if}
    </div>
{/if}
