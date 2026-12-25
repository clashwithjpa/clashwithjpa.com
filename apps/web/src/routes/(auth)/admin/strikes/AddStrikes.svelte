<script lang="ts">
    import Button from "#lib/components/ui/Button.svelte";
    import EmptyState from "#lib/components/ui/EmptyState.svelte";
    import Input from "#lib/components/ui/Input.svelte";
    import Select from "#lib/components/ui/Select.svelte";
    import { rowTone } from "#lib/components/ui/table/card.js";
    import { cn } from "#lib/utils.js";
    import SolarArrowRight from "~icons/solar/arrow-right-linear";
    import SolarUsers from "~icons/solar/users-group-rounded-bold-duotone";
    import PlayerName from "./PlayerName.svelte";
    import PointsStepper from "./PointsStepper.svelte";
    import { plural, signed, type Draft, type Person, type StrikeRule } from "./strikes";

    let { members, rules, onReview }: { members: Person[]; rules: StrikeRule[]; onReview: (drafts: Draft[]) => void } = $props();

    const CUSTOM = "custom";

    let search = $state("");
    let picked = $state<string[]>([]);
    let ruleId = $state("");
    let custom = $state("");
    let context = $state("");
    let points = $state(1);

    const rule = $derived(rules.find((r) => r.id === ruleId));
    const reason = $derived((ruleId === CUSTOM ? custom.trim() : rule?.label) ?? "");
    const shown = $derived.by(() => {
        const q = search.trim().toLowerCase();
        return members
            .filter((m) => [m.name, m.tag, m.owner?.name].some((text) => text?.toLowerCase().includes(q)))
            .toSorted((a, b) => a.name.localeCompare(b.name));
    });
    const options = $derived([
        ...rules.map((r) => ({ value: r.id, label: r.label, hint: signed(r.points) })),
        { value: CUSTOM, label: "Something else" },
    ]);

    function review() {
        const wanted = new Set(picked);
        onReview(
            members
                .filter((m) => wanted.has(m.tag))
                .map((player) => ({ player, playerTag: player.tag, playerName: player.name, points, reason, context: context.trim() || null })),
        );
    }
</script>

<div class="@container flex flex-col gap-5">
    <div class="flex flex-col gap-3">
        <label class="flex flex-col gap-1.5 text-sm font-medium text-taupe-200">
            What happened
            <Select
                bind:value={ruleId}
                {options}
                placeholder="Pick a rule"
                aria-label="What happened"
                onValueChange={(id) => (points = rules.find((r) => r.id === id)?.points ?? points)}
            />
        </label>
        {#if ruleId === CUSTOM}
            <Input placeholder="Reason" aria-label="Reason" maxlength={100} bind:value={custom} />
        {/if}
        <label class="flex flex-col gap-1.5 text-sm font-medium text-taupe-200">
            Where or when
            <Input placeholder="Optional, like vs BD LORD$" maxlength={120} bind:value={context} />
        </label>
        <div class="flex items-center justify-between gap-3">
            <span class="text-sm font-medium text-taupe-200">Points each</span>
            <PointsStepper value={points} label="each player" onChange={(value) => (points = value)} />
        </div>
    </div>

    <div class="flex flex-col gap-2">
        <div class="flex items-baseline justify-between gap-3">
            <h3 class="text-sm font-medium text-taupe-200">Who</h3>
            {#if picked.length}<span class="text-xs text-taupe-400">{picked.length} picked</span>{/if}
        </div>
        {#if members.length}
            <Input type="search" placeholder="Search members" aria-label="Search members" bind:value={search} />
            <ul class="-mx-2 flex flex-col">
                {#each shown as member (member.tag)}
                    {const on = $derived(picked.includes(member.tag))}
                    <li data-avatar-host>
                        <label
                            class={cn("flex cursor-pointer items-center gap-3 rounded-xl px-2 py-1.5 transition-colors duration-200", rowTone(on))}
                        >
                            <Input
                                type="checkbox"
                                checked={on}
                                onchange={() => (picked = on ? picked.filter((t) => t !== member.tag) : [...picked, member.tag])}
                            />
                            <PlayerName player={member} />
                        </label>
                    </li>
                {:else}
                    <li class="py-6 text-center text-sm text-taupe-400">No members match that search.</li>
                {/each}
            </ul>
        {:else}
            <EmptyState compact icon={SolarUsers} title="Members aren't loaded yet" text="They're read from the game every half hour." />
        {/if}
    </div>

    <div class="sticky bottom-0 z-10 -my-3 bg-taupe-900 py-3 shadow-[0_1.5rem_0_var(--color-taupe-900)]">
        <Button variant="success" class="w-full" disabled={!picked.length || !reason} onclick={review}>
            {picked.length ? `Review ${plural(picked.length, "strike")}` : "Review"}
            <SolarArrowRight class="size-4.5" />
        </Button>
    </div>
</div>
