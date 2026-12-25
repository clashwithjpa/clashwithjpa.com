<script lang="ts">
    import Button from "#lib/components/ui/Button.svelte";
    import Input from "#lib/components/ui/Input.svelte";
    import { OPTION, POPUP } from "#lib/components/ui/popup.js";
    import Select from "#lib/components/ui/Select.svelte";
    import Spinner from "#lib/components/ui/Spinner.svelte";
    import { tapAway } from "#lib/components/ui/tapAway.js";
    import { TONE_TEXT } from "#lib/components/ui/tones.js";
    import { cn } from "#lib/utils.js";
    import { overlayScrollbar } from "#lib/utils/overlayScrollbar.js";
    import { Menu } from "@ark-ui/svelte/menu";
    import { Portal } from "@ark-ui/svelte/portal";
    import type { GetStrikeClansResponse } from "@repo/clashofclans-client";
    import { untrack } from "svelte";
    import { flip } from "svelte/animate";
    import { slide } from "svelte/transition";
    import SolarAdd from "~icons/solar/add-linear";
    import SolarCopy from "~icons/solar/copy-bold-duotone";
    import SolarDiskette from "~icons/solar/diskette-bold-duotone";
    import SolarMagic from "~icons/solar/magic-stick-3-bold-duotone";
    import SolarPen from "~icons/solar/pen-2-bold-duotone";
    import SolarTrash from "~icons/solar/trash-bin-trash-bold-duotone";
    import CopyRules from "./CopyRules.svelte";
    import PointsStepper from "./PointsStepper.svelte";
    import type { StrikeConfig, StrikeRule } from "./strikes";

    let {
        config,
        clanName,
        others,
        autoRules,
        needs,
        onSave,
    }: {
        config: StrikeConfig;
        clanName: string;
        others: GetStrikeClansResponse["data"]["clans"];
        autoRules: StrikeRule[];
        needs: { donations: number; attacks: number };
        /** Resolves to `false` when nothing was saved. */
        onSave: (config: StrikeConfig, copyTo: string[]) => Promise<unknown>;
    } = $props();

    type Check = NonNullable<StrikeRule["check"]>;
    const CHECKS: Record<Check, string> = {
        war_missed_one: "Finds anyone who skipped one war attack.",
        war_missed_all: "Finds anyone who never attacked in a war.",
        war_mirror_first: "Finds first hits on someone other than the mirror.",
        war_mirror_win: "Finds mirrors left under 3★ in won FWA wars.",
        war_triple_lose: "Finds 3★ hits in lost FWA wars.",
        raid_attacks: "Finds raiders who stopped before 6 attacks.",
        raid_gold: "Finds raiders who looted less gold than this.",
        season_donations: "",
        season_attacks: "",
        games_min: "Finds players who joined but stopped below the clan's requirement.",
        games_max: "Finds players who scored at least this many points.",
    };
    const about = (check: Check) => {
        if (check === "season_donations") return `Finds members under ${needs.donations.toLocaleString()} donated + received at season end.`;
        if (check === "season_attacks") return `Finds members under ${needs.attacks.toLocaleString()} attacks won at season end.`;
        return CHECKS[check];
    };

    let kickAt = $state(untrack(() => config.kickAt));
    let reduce = $state(untrack(() => [...config.reduceDays].sort((a, b) => a - b).join(",")));
    let reset = $state(untrack(() => String(config.resetMonths)));
    let rules = $state(untrack(() => config.rules.map((r) => ({ ...r }))));
    let saving = $state(false);
    let issue = $state("");
    let copy = $state<CopyRules>();

    const reduceOptions = $derived.by(() => {
        const options = [
            { value: "", label: "Never" },
            { value: "1", label: "1st of every month" },
            { value: "1,15", label: "1st and 15th of every month" },
        ];
        return options.some((o) => o.value === reduce) ? options : [...options, { value: reduce, label: `Days ${reduce.replaceAll(",", ", ")}` }];
    });
    const RESETS = [
        { value: "0", label: "Never" },
        { value: "1", label: "Every month" },
        { value: "2", label: "Every 2 months" },
        { value: "3", label: "Every 3 months" },
        { value: "6", label: "Every 6 months" },
        { value: "12", label: "Every year" },
    ];

    const missing = $derived(autoRules.filter((auto) => !rules.some((r) => r.check === auto.check)));

    function addRule(id: string) {
        const auto = missing.find((r) => r.id === id);
        rules = [auto ? { ...auto } : { id: crypto.randomUUID().slice(0, 12), label: "", points: 1, check: null, target: null }, ...rules];
    }

    function valid() {
        issue = "";
        if (!kickAt || kickAt % 0.5) issue = "The kick limit has to be a whole or half number.";
        else if (kickAt < 0.5 || kickAt > 100) issue = "The kick limit has to be between 0.5 and 100.";
        else if (rules.length > 60) issue = "A clan can have up to 60 rules.";
        else if (rules.some((r) => !r.label.trim())) issue = "Every rule needs a name.";
        else if (rules.some((r) => r.target !== null && !(r.target > 0 && Number.isInteger(r.target))))
            issue = "Fill in a whole number for every rule that checks against one.";
        return !issue;
    }

    async function save(copyTo: string[] = []) {
        saving = true;
        const result = await onSave(
            {
                kickAt,
                reduceDays: reduce ? reduce.split(",").map(Number) : [],
                resetMonths: Number(reset),
                rules: rules.map((r) => ({ ...r, label: r.label.trim() })),
            },
            copyTo,
        );
        saving = false;
        return result;
    }

    let adding = $state(false);
    const away = tapAway(() => (adding = false));
</script>

{#snippet option(value: string, label: string, hint: string, auto = false)}
    <Menu.Item {value} class={cn(OPTION, "items-start gap-2.5")}>
        {#if auto}<SolarMagic class={cn("mt-0.5 size-4 shrink-0", TONE_TEXT.blue)} />{:else}<SolarPen class="mt-0.5 size-4 shrink-0" />{/if}
        <span class="min-w-0">{label}<span class="block text-xs text-taupe-400">{hint}</span></span>
    </Menu.Item>
{/snippet}

<div class="flex flex-col gap-6">
    <section class="flex flex-col gap-3">
        <label class="flex flex-col gap-1.5 text-sm font-medium text-taupe-200">
            Kick limit
            <Input type="number" min={0.5} step={0.5} bind:value={kickAt} />
        </label>
        <label class="flex flex-col gap-1.5 text-sm font-medium text-taupe-200">
            1 strike comes off
            <Select bind:value={reduce} options={reduceOptions} aria-label="When 1 strike comes off" />
        </label>
        <label class="flex flex-col gap-1.5 text-sm font-medium text-taupe-200">
            Back to zero
            <Select bind:value={reset} options={RESETS} aria-label="When strikes go back to zero" />
            {#if reset !== "0"}<span class="text-xs font-normal text-taupe-400">On the 1st, counted from January.</span>{/if}
        </label>
    </section>

    <section class="flex flex-col gap-3">
        <div class="flex items-center justify-between gap-3">
            <h3 class="text-sm font-semibold text-taupe-50">Rules</h3>
            {#if missing.length}
                <Menu.Root
                    bind:open={adding}
                    onSelect={(details) => addRule(details.value)}
                    positioning={{ placement: "bottom-end", gutter: 6 }}
                    lazyMount
                    unmountOnExit
                >
                    <Menu.Trigger>
                        {#snippet asChild(props)}
                            <Button size="sm" {...props() as object}><SolarAdd class="size-4" />Add rule</Button>
                        {/snippet}
                    </Menu.Trigger>
                    <Portal>
                        <Menu.Positioner>
                            <Menu.Content
                                class={cn(POPUP, "z-9999 max-h-(--available-height) w-80 max-w-[calc(100vw-1rem)] overflow-y-auto p-1.5")}
                                {@attach away}
                                {@attach overlayScrollbar}
                            >
                                {@render option("own", "Your own rule", "You pick who gets it when adding strikes.")}
                                {#each missing as rule (rule.id)}{@render option(rule.id, rule.label, about(rule.check!), true)}{/each}
                            </Menu.Content>
                        </Menu.Positioner>
                    </Portal>
                </Menu.Root>
            {:else}
                <Button size="sm" onclick={() => addRule("own")}><SolarAdd class="size-4" />Add rule</Button>
            {/if}
        </div>
        <p class="-mt-1 text-xs text-taupe-400">
            Rules with <SolarMagic class={cn("inline size-4 align-text-bottom", TONE_TEXT.blue)} /> find players by themselves. The rest you pick by hand.
        </p>
        <ul class="flex flex-col gap-2">
            {#each rules as rule, i (rule.id)}
                <li class="flex flex-col gap-2 rounded-2xl bg-taupe-800 p-2" animate:flip={{ duration: 200 }} transition:slide={{ duration: 180 }}>
                    <div class="flex items-center gap-1.5">
                        <Input
                            bind:value={rule.label}
                            maxlength={100}
                            placeholder="What they did"
                            aria-label="Rule name"
                            class="h-8 min-w-0 flex-1 rounded-xl px-1.5 text-sm"
                        />
                        <PointsStepper value={rule.points} label={rule.label || "this rule"} onChange={(value) => (rule.points = value)} />
                        <Button
                            variant="ghost-danger"
                            size="icon"
                            class="size-8"
                            tooltip="Remove rule"
                            onclick={() => (rules = rules.toSpliced(i, 1))}
                        >
                            <SolarTrash />
                        </Button>
                    </div>
                    {#if rule.check}
                        <div class="flex items-center gap-2 px-1.5 text-xs text-taupe-400">
                            <SolarMagic class={cn("size-4 shrink-0", TONE_TEXT.blue)} />
                            <span class="min-w-0 flex-1">{about(rule.check)}</span>
                            {#if rule.target !== null}
                                <Input
                                    type="number"
                                    min={1}
                                    step={500}
                                    bind:value={rule.target}
                                    aria-label="Limit for {rule.label}"
                                    class="w-28 [&_input]:h-9 [&_input]:rounded-xl [&_input]:bg-taupe-700 [&_input]:pr-9 [&_input]:pl-3 [&_input]:hover:bg-taupe-600"
                                />
                            {/if}
                        </div>
                    {/if}
                </li>
            {/each}
        </ul>
    </section>

    <div class="sticky bottom-0 z-10 -my-3 flex flex-col gap-3 bg-taupe-900 py-3 shadow-[0_1.5rem_0_var(--color-taupe-900)]">
        {#if issue}<p class="text-sm {TONE_TEXT.red}" role="alert" transition:slide={{ duration: 160 }}>{issue}</p>{/if}
        <div class="flex gap-2">
            {#if others.length}
                <Button disabled={saving} onclick={() => valid() && copy?.show()}><SolarCopy class="size-4.5" />Copy to other clans</Button>
            {/if}
            <Button variant="success" class="flex-1" disabled={saving} onclick={() => valid() && save()}>
                {#if saving}<Spinner class="size-4.5" />{:else}<SolarDiskette class="size-4.5" />{/if}Save rules
            </Button>
        </div>
    </div>
</div>

<CopyRules bind:this={copy} {clanName} clans={others} onCopy={save} />
