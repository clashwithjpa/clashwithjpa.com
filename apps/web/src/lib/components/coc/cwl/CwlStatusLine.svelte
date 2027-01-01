<script lang="ts">
    import Icon from "#lib/components/ui/Icon.svelte";
    import { cn } from "#lib/utils.js";
    import { countdown, STATUS, type CwlClan, type CwlWar } from "./cwl";

    let { clan, war, now, day = clan.day }: { clan: CwlClan; war: CwlWar | null; now: number; day?: number | null } = $props();

    const look = $derived(STATUS[!war || day === clan.day ? clan.status : war.state === "preparation" ? "preparation" : "ended"]);
    const timer = $derived(war && countdown(war, now));
    const RESULT = {
        win: { label: "Victory", class: "text-[#b9f07a]" },
        lose: { label: "Defeat", class: "text-[#ff8a75]" },
        tie: { label: "Draw", class: "text-white" },
    } as const;
</script>

<div class="flex flex-wrap items-center justify-between gap-2 font-coc">
    <span class="flex items-center gap-2">
        <span
            class={cn(
                "rounded-md border border-black bg-linear-to-b px-2.5 py-0.5 text-xs font-bold text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.35)] text-outline",
                look.chip,
            )}
        >
            {look.label}
        </span>
        {#if day}<span class="text-xs text-parchment/80">Day {day} of {clan.days.length}</span>{/if}
    </span>
    {#if timer}
        <span class="flex items-center gap-1.5 text-sm font-bold text-white text-outline">
            <Icon name="clock" class="size-5" />
            <span class="text-parchment/80 text-shadow-none">{timer.label}</span>
            <span class="tabular-nums">{timer.left}</span>
        </span>
    {:else if war?.result}
        <span class={cn("text-sm font-bold text-outline", RESULT[war.result].class)}>{RESULT[war.result].label}</span>
    {/if}
</div>
