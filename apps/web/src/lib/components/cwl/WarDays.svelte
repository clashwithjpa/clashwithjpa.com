<script lang="ts" module>
    export const WAR_DAYS_NOTE =
        "One box per war day. A number is the stars they got, ✕ is a missed attack, • still has to attack and – wasn't picked.";
</script>

<script lang="ts">
    import { TONE } from "#lib/components/ui/tones.js";
    import { cn } from "#lib/utils.js";
    import type { RosterMember, WarDay } from "#lib/utils/roster.js";

    let { days, marks, class: className = "" }: { days: WarDay[]; marks: RosterMember["days"]; class?: string } = $props();

    const IDLE = "bg-taupe-700/50 text-taupe-400";
    function cell(state: WarDay, mark: RosterMember["days"][number]) {
        if (!state) return { text: "", tone: "bg-taupe-700/30", tip: "No war yet" };
        if (!mark) return { text: "–", tone: IDLE, tip: "Not picked" };
        if (mark.attack) {
            const { stars, destruction } = mark.attack;
            return { text: stars, tone: TONE.green, tip: `${stars} ${stars === 1 ? "star" : "stars"}, ${Math.round(destruction)}%` };
        }
        if (state === "warEnded") return { text: "✕", tone: TONE.red, tip: "Missed the attack" };
        if (state === "inWar") return { text: "•", tone: TONE.amber, tip: "Still has to attack" };
        return { text: "•", tone: IDLE, tip: "Picked, war hasn't started" };
    }
</script>

<ol class={cn("flex gap-0.5 text-xs font-semibold tabular-nums", className)} aria-label="War days">
    {#each days as state, i (i)}
        {const { text, tone, tip } = $derived(cell(state, marks[i] ?? null))}
        <li class={cn("grid h-4.5 w-6 place-items-center rounded-md", tone)} data-tip="Day {i + 1}: {tip}" data-tip-tap>
            <span aria-hidden="true">{text}</span><span class="sr-only">Day {i + 1}: {tip}</span>
        </li>
    {/each}
</ol>
