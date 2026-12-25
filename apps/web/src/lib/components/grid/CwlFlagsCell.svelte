<script lang="ts">
    import Badge from "#lib/components/ui/Badge.svelte";
    import type { Component } from "svelte";
    import SolarArmchair from "~icons/solar/armchair-bold-duotone";
    import SolarCoins from "~icons/solar/coins-bold-duotone";
    import SolarDangerTriangle from "~icons/solar/danger-triangle-bold-duotone";
    import SolarRepeat from "~icons/solar/repeat-bold-duotone";
    import SolarShieldOff from "~icons/solar/shield-off-bold-duotone";
    import SolarStarHalf from "~icons/solar/star-half-bold-duotone";
    import SolarStarOff from "~icons/solar/star-off-bold-duotone";

    let {
        topDonorOf = 0,
        b2b = 0,
        strikes = 0,
        missed = 0,
        zeroStars = 0,
        starSteals = 0,
        benched = 0,
        loading = false,
    }: {
        topDonorOf?: number;
        b2b?: number;
        strikes?: number;
        missed?: number;
        zeroStars?: number;
        starSteals?: number;
        benched?: number;
        loading?: boolean;
    } = $props();

    type Flag = { content: string; title: string; icon: Component; variant: "green" | "purple" | "red" | "amber" | "ghost" };

    let flags = $derived(
        [
            topDonorOf > 0 && {
                content: "Top donor",
                title: `In the clan's top ${topDonorOf} donors among eligible players (6 + war wins)`,
                icon: SolarCoins,
                variant: "green",
            },
            b2b > 0 && { content: `B2B ${b2b}`, title: `Bonus in ${b2b} of the last 6 seasons`, icon: SolarRepeat, variant: "purple" },
            strikes > 0 && {
                content: `${Math.round(strikes * 10) / 10} strike${strikes === 1 ? "" : "s"}`,
                title: "Clan strikes right now, over all their accounts",
                icon: SolarDangerTriangle,
                variant: "red",
            },
            missed > 0 && { content: `Missed ×${missed}`, title: "In the lineup but didn't attack", icon: SolarShieldOff, variant: "red" },
            zeroStars > 0 && { content: `0★ ×${zeroStars}`, title: "Attacks that got no stars", icon: SolarStarOff, variant: "red" },
            starSteals > 0 && {
                content: `Star steal ×${starSteals}`,
                title: "With 8★ already, hit a base 3+ places lower while a base in reach was still untouched",
                icon: SolarStarHalf,
                variant: "amber",
            },
            benched > 0 && { content: `Benched ×${benched}`, title: "Rounds left out of the lineup", icon: SolarArmchair, variant: "ghost" },
        ].filter(Boolean) as Flag[],
    );
</script>

{#if flags.length > 0}
    <div class="flex flex-wrap items-center gap-1">
        {#each flags as f (f.content)}
            <span data-tip={f.title}><Badge variant={f.variant} content={f.content} icon={f.icon} /></span>
        {/each}
    </div>
{:else if loading}
    <span class="block h-3.5 w-16 skeleton"></span>
{:else}
    <span class="text-taupe-500">-</span>
{/if}
