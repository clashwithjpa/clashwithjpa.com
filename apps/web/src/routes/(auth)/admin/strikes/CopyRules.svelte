<script lang="ts">
    import Dialog from "#lib/components/ui/Dialog.svelte";
    import Input from "#lib/components/ui/Input.svelte";
    import { overlayScrollbar } from "#lib/utils/overlayScrollbar.js";
    import type { GetStrikeClansResponse } from "@repo/clashofclans-client";
    import SolarFlag from "~icons/solar/flag-bold-duotone";
    import { clanLabel, plural } from "./strikes";

    let {
        clanName,
        clans,
        onCopy,
    }: {
        clanName: string;
        clans: GetStrikeClansResponse["data"]["clans"];
        /** Resolve to `false` to keep the dialog open. */
        onCopy: (tags: string[]) => Promise<unknown>;
    } = $props();

    let open = $state(false);
    let picked = $state.raw<string[]>([]);

    export function show() {
        picked = [];
        open = true;
    }

    const all = $derived(picked.length === clans.length);
</script>

{#snippet row(label: string, checked: boolean, toggle: () => void, clan?: (typeof clans)[number])}
    <li>
        <label class="flex min-h-11 cursor-pointer items-center gap-3 px-3.5 transition-colors duration-200 hover:bg-taupe-800">
            <Input type="checkbox" {checked} indeterminate={!clan && picked.length > 0 && !all} onchange={toggle} />
            {#if clan?.badge}
                <img src={clan.badge} alt="" class="size-7 shrink-0 object-contain" />
            {:else if clan}
                <SolarFlag class="size-7 shrink-0 p-1 text-taupe-400" />
            {/if}
            <span class="min-w-0 truncate text-sm font-medium text-taupe-100">{label}</span>
        </label>
    </li>
{/snippet}

<Dialog
    bind:open
    title="Copy rules to other clans"
    description="Replaces the rules, kick limit and when strikes come off in the clans you pick. {clanName} is saved too."
    confirmText={picked.length ? `Copy to ${plural(picked.length, "clan")}` : "Copy"}
    confirmDisabled={!picked.length}
    onConfirm={() => onCopy(picked)}
>
    <div class="relative">
        <ul {@attach overlayScrollbar} class="max-h-80 overflow-y-auto rounded-2xl bg-taupe-950/40">
            {#if clans.length > 1}{@render row("All clans", all, () => (picked = all ? [] : clans.map((clan) => clan.tag)))}{/if}
            {#each clans as clan (clan.tag)}
                {const on = $derived(picked.includes(clan.tag))}
                {@render row(clanLabel(clan), on, () => (picked = on ? picked.filter((tag) => tag !== clan.tag) : [...picked, clan.tag]), clan)}
            {/each}
        </ul>
    </div>
</Dialog>
