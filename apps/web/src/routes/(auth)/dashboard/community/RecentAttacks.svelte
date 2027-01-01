<script lang="ts">
    import Select from "#lib/components/ui/Select.svelte";
    import { TONE_TEXT } from "#lib/components/ui/tones.js";
    import TownHall from "#lib/components/ui/TownHall.svelte";
    import { formatRelativeTime } from "#lib/utils.js";
    import { parseGameTime } from "#lib/utils/game.js";
    import { details } from "#lib/utils/names.js";
    import { overlayScrollbar } from "#lib/utils/overlayScrollbar.js";
    import { getCOCPlayerBattleLog, getUserAccounts } from "@repo/clashofclans-client";
    import { onMount } from "svelte";
    import SolarStarFilled from "~icons/solar/star-bold";

    let { onChoose }: { onChoose: (link: string) => void } = $props();
    let accounts = $state<{ label: string; value: string }[]>([]);
    let tag = $state("");
    let attacks = $state<{ link: string; stars: number; destruction: number; opponent: string; townHall: number | null; about?: string }[]>([]);
    let loading = $state(true);
    let issue = $state("");
    const modes = { legend: "Legend", homeVillage: "Multiplayer", ranked: "Ranked" };

    async function loadAttacks(value: string) {
        tag = value;
        loading = true;
        issue = "";
        attacks = [];
        try {
            const response = await getCOCPlayerBattleLog({ path: { tag: value }, throwOnError: true });
            if (tag !== value) return;
            attacks = response.data.data.battleLog.items.flatMap((entry) => {
                const code = entry.armyShareCode?.trim();
                if (!entry.attack || !code) return [];
                const link = code.startsWith("https://link.clashofclans.com/")
                    ? code
                    : `https://link.clashofclans.com/en?action=CopyArmy&army=${encodeURIComponent(code)}`;
                return [
                    {
                        link,
                        stars: entry.stars,
                        destruction: entry.destructionPercentage,
                        opponent: entry.opponentName || "Unknown player",
                        townHall: entry.opponentTownHallLevel ?? null,
                        about: details(
                            modes[entry.battleType] ?? "Attack",
                            entry.battleTimestamp && formatRelativeTime(parseGameTime(entry.battleTimestamp)),
                        ),
                    },
                ];
            });
            if (!attacks.length) issue = "No recent attacks with an army link for this account.";
        } catch {
            if (tag === value) issue = "Battle log unavailable. Try another account or paste your army link.";
        } finally {
            if (tag === value) loading = false;
        }
    }

    onMount(async () => {
        try {
            const result = await getUserAccounts({ throwOnError: true });
            accounts = result.data.data.accounts.map(({ cocAccountTag }) => ({ label: cocAccountTag, value: cocAccountTag }));
            if (accounts.length === 1) await loadAttacks(accounts[0].value);
            if (!accounts.length) issue = "No linked accounts. Paste your army link instead.";
        } catch {
            issue = "Could not load your linked accounts.";
        } finally {
            loading = false;
        }
    });
</script>

<div class="relative flex flex-col gap-2">
    {#if accounts.length > 1}
        <Select options={accounts} value={tag} onValueChange={loadAttacks} placeholder="Choose a linked account" />
    {:else if tag}
        <span class="text-xs text-taupe-400">{tag}</span>
    {/if}
    {#if loading}
        <div class="h-26 skeleton rounded-2xl"></div>
    {:else if issue}
        <p class="text-sm text-taupe-400">{issue}</p>
    {:else if attacks.length}
        <div {@attach overlayScrollbar} class="max-h-52 overflow-y-auto rounded-2xl bg-taupe-800 p-1.5">
            {#each attacks as attack, i (i)}
                <button
                    type="button"
                    class="tap flex w-full items-center gap-3 rounded-xl px-2.5 py-1.5 text-left text-sm outline-none hover:bg-taupe-700 focus-visible:ring-2 focus-visible:ring-taupe-400/70"
                    onclick={() => onChoose(attack.link)}
                >
                    <TownHall level={attack.townHall} class="size-8" />
                    <span class="flex min-w-0 flex-1 flex-col">
                        <span class="truncate font-medium text-taupe-100">{attack.opponent}</span>
                        <span class="truncate text-xs text-taupe-400">{attack.about}</span>
                    </span>
                    <span class="text-taupe-300 tabular-nums">{attack.destruction}%</span>
                    <span class="flex items-center gap-1 tabular-nums">{attack.stars}<SolarStarFilled class="size-4 {TONE_TEXT.amber}" /></span>
                </button>
            {/each}
        </div>
        <p class="text-xs text-taupe-400">Pick an attack to use its army. The result stays private.</p>
    {/if}
</div>
