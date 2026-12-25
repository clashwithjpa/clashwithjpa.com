<script lang="ts">
    import Field from "#lib/components/form/Field.svelte";
    import FormError from "#lib/components/form/FormError.svelte";
    import { spaForm } from "#lib/components/form/spaForm.js";
    import SubmitButton from "#lib/components/form/SubmitButton.svelte";
    import Badge from "#lib/components/ui/Badge.svelte";
    import Button from "#lib/components/ui/Button.svelte";
    import ConfirmationDialog from "#lib/components/ui/ConfirmationDialog.svelte";
    import Dialog from "#lib/components/ui/Dialog.svelte";
    import Input from "#lib/components/ui/Input.svelte";
    import Panel from "#lib/components/ui/Panel.svelte";
    import Select from "#lib/components/ui/Select.svelte";
    import { TONE, TONE_TEXT } from "#lib/components/ui/tones.js";
    import { toast } from "#lib/toast.js";
    import { cn, errorMessage } from "#lib/utils.js";
    import { edgeFade } from "#lib/utils/edgeFade.js";
    import { overlayScrollbar } from "#lib/utils/overlayScrollbar.js";
    import { createCwlSeason, deleteCwlSeason } from "@repo/clashofclans-client";
    import { z } from "zod";
    import SolarAdd from "~icons/solar/add-linear";
    import SolarCheckCircle from "~icons/solar/check-circle-bold";
    import SolarPen from "~icons/solar/pen-bold-duotone";
    import SolarRefresh from "~icons/solar/refresh-linear";
    import SolarTrashBinTrash from "~icons/solar/trash-bin-trash-bold-duotone";
    import RenameSeasonDialog from "./RenameSeasonDialog.svelte";
    import type { SaveSettings, Season, Settings } from "./settings.js";

    let {
        settings,
        seasons,
        failed,
        save,
        reloadSeasons,
        onDeleted,
    }: {
        settings: Settings | null;
        seasons: Season[] | null;
        failed: boolean;
        save: SaveSettings;
        reloadSeasons: () => Promise<void>;
        onDeleted: () => Promise<void>;
    } = $props();

    const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
    const SEARCH_FROM = 7;
    const now = new Date();

    const currentId = $derived(settings?.currentCwlSeasonId ?? null);
    const current = $derived(seasons?.find((s) => s.id === currentId));
    const subtitle = $derived.by(() => {
        if (!settings || !seasons) return "Sign-ups go to the season you tick.";
        if (current) return `Sign-ups go to ${current.name}. Tick another to switch.`;
        return "Nobody can sign up right now. Tick a season to open it.";
    });
    let savingCurrent = false;
    let list = $state<HTMLElement>();
    let stopOpen = $state(false);
    let search = $state("");
    let renaming = $state<Season | null>(null);
    const shown = $derived.by(() => {
        const query = search.trim().toLowerCase();
        return query ? (seasons ?? []).filter((s) => `${s.name} ${s.month} ${s.year}`.toLowerCase().includes(query)) : (seasons ?? []);
    });

    const years = $derived([...new Set(shown.map((s) => s.year))].map((year) => ({ year, seasons: shown.filter((s) => s.year === year) })));

    // A boolean, so ticking a season doesn't move the list under the pointer.
    const browsing = $derived(!!settings && !search.trim());
    $effect(() => {
        const row = browsing && list?.querySelector("[aria-current]");
        if (!row || !list) return;
        const offset = row.getBoundingClientRect().top - list.getBoundingClientRect().top;
        list.scrollTop += offset - (list.clientHeight - row.clientHeight) / 2;
    });

    const count = (total: number, noun: string) => `${total} ${noun}${total === 1 ? "" : noun.endsWith("s") ? "es" : "s"}`;

    function lost({ applications, bonuses }: Season) {
        const parts = [applications && count(applications, "application"), bonuses && count(bonuses, "awarded bonus")].filter(Boolean);
        if (!parts.length) return "Nobody has applied to it and no bonus was awarded. This cannot be undone.";
        return `${parts.join(" and ")} ${applications + bonuses === 1 ? "is" : "are"} deleted with it. This cannot be undone.`;
    }

    async function setCurrent(season: Season | null) {
        if (savingCurrent) return false;
        savingCurrent = true;
        const failure = await save({ currentCwlSeasonId: season?.id ?? null });
        savingCurrent = false;
        if (failure) toast.error("Failed to change the current season", { description: failure });
        else toast.success(season ? `${season.name} is now the current season` : "No season is active now");
        return !failure;
    }

    function nextAvailableName(base: string) {
        const taken = new Set(seasons?.map((s) => s.name));
        if (!taken.has(base)) return base;
        let suffix = 2;
        while (taken.has(`${base} ${suffix}`)) suffix++;
        return `${base} ${suffix}`;
    }

    const form = spaForm(
        z.object({
            month: z.string().min(1).default(MONTHS[now.getMonth()]!),
            year: z
                .number({ error: "Enter a year" })
                .int("Enter a whole year")
                .nullable()
                .refine((year) => year !== null, "Enter a year")
                .default(now.getFullYear()),
            name: z.string().trim().default(""),
        }),
        {
            onSubmit: async (values, { fieldErrors }) => {
                const year = values.year!;
                const name = nextAvailableName(values.name || `${values.month} ${year}`);
                try {
                    const resp = await createCwlSeason({ body: { name, month: values.month, year } });
                    if (resp.data) {
                        toast.success(`${name} created`);
                        values.name = "";
                        await reloadSeasons();
                        return;
                    }
                    if (fieldErrors((resp.error as { error?: unknown } | undefined)?.error)) return;
                    return errorMessage(resp.error) ?? "Failed to create the season";
                } catch (e) {
                    return errorMessage(e) ?? "Failed to create the season";
                }
            },
        },
    );
    const { form: values, attach, submitting } = form;

    async function remove(season: Season) {
        try {
            const resp = await deleteCwlSeason({ path: { id: season.id } });
            if (resp.data) {
                toast.success(`${season.name} deleted`);
                await onDeleted();
                return;
            }
            toast.error(`Couldn't delete ${season.name}`, { description: errorMessage(resp.error) });
        } catch (e) {
            toast.error(`Couldn't delete ${season.name}`, { description: errorMessage(e) });
        }
        return false;
    }
</script>

{#snippet row(season: Season)}
    {const active = $derived(season.id === currentId)}
    <li
        aria-current={active || undefined}
        class={cn("flex h-14 items-center gap-3 pr-3 pl-1.5 transition-colors duration-200", active ? "bg-emerald-500/10" : "hover:bg-taupe-900")}
    >
        <Button
            size="icon"
            variant="ghost"
            class={cn("-mr-1.5", active && TONE_TEXT.green)}
            tooltip={active ? "Stop using it" : "Make it the current season"}
            aria-label="Current season: {season.name}"
            aria-pressed={active}
            disabled={!settings}
            onclick={() => (active ? (stopOpen = true) : setCurrent(season))}
        >
            {#if active}<SolarCheckCircle />{:else}<span class="size-4 rounded-full border-2 border-taupe-500"></span>{/if}
        </Button>
        <span
            class={cn(
                "grid size-10 shrink-0 place-items-center rounded-xl text-xs font-semibold max-sm:hidden",
                active ? TONE.green : "bg-taupe-800 text-taupe-200",
            )}
            aria-hidden="true"
        >
            {season.month.slice(0, 3)}
        </span>
        <div class="min-w-0 flex-1">
            <div class="flex min-w-0 items-center gap-2">
                <span class="truncate text-sm font-medium text-taupe-50">{season.name}</span>
                {#if active}<Badge variant="green" content="Current" class="max-sm:hidden" />{/if}
            </div>
            <p class="truncate text-xs text-taupe-400">
                {season.applications ? `${season.applications} applied` : "Nobody applied yet"}
                {#if season.bonuses}· {count(season.bonuses, "bonus")}{/if}
            </p>
        </div>
        <div class="flex shrink-0 items-center sm:gap-1">
            <Button
                size="icon"
                variant="ghost"
                class="text-taupe-400"
                tooltip="Rename {season.name}"
                tooltipPlacement="top"
                onclick={() => (renaming = season)}
            >
                <SolarPen />
            </Button>
            <ConfirmationDialog
                title="Delete {season.name}?"
                description={lost(season)}
                confirmText="Delete"
                tone="danger"
                onConfirm={() => remove(season)}
            >
                <Button
                    size="icon"
                    variant="ghost-danger"
                    class="text-taupe-400 hover:text-red-400"
                    tooltip="Delete {season.name}"
                    tooltipPlacement="top"
                >
                    <SolarTrashBinTrash />
                </Button>
            </ConfirmationDialog>
        </div>
    </li>
{/snippet}

<Panel title="CWL seasons" {subtitle}>
    <div class="flex flex-col gap-5">
        <div class="flex flex-col gap-2">
            {#if failed && !seasons}
                <div class="flex flex-col items-center gap-3 py-6 text-center" role="alert">
                    <p class="text-sm text-taupe-400">Couldn't load the seasons.</p>
                    <Button size="sm" onclick={reloadSeasons}><SolarRefresh class="size-4" />Try again</Button>
                </div>
            {:else if !seasons}
                <div class="h-10 skeleton rounded-2xl"></div>
                <div class="h-96 overflow-hidden rounded-2xl bg-taupe-950" aria-hidden="true">
                    <div class="flex h-9 items-center justify-between px-3">
                        <div class="h-3 w-9 skeleton"></div>
                        <div class="h-3 w-16 skeleton"></div>
                    </div>
                    {#each [28, 36, 24, 32, 28, 34] as width, i (i)}
                        <div class="flex h-14 items-center gap-3 px-3.5">
                            <div class="size-4 shrink-0 skeleton rounded-full"></div>
                            <div class="size-10 shrink-0 skeleton rounded-xl max-sm:hidden"></div>
                            <div class="flex flex-col gap-1.5">
                                <div class="h-3.5 skeleton" style:width="{width * 0.25}rem"></div>
                                <div class="h-3 w-36 skeleton"></div>
                            </div>
                        </div>
                    {/each}
                </div>
            {:else if seasons.length === 0}
                <p class="py-4 text-center text-sm text-taupe-400">No seasons yet. Add the first one below.</p>
            {:else}
                {#if seasons.length >= SEARCH_FROM}
                    <Input bind:value={search} type="search" placeholder="Search {seasons.length} seasons" aria-label="Search seasons" />
                {/if}
                {#if shown.length === 0}
                    <p class="py-4 text-center text-sm text-taupe-400">No season matches "{search.trim()}".</p>
                {:else}
                    <div class="relative overflow-hidden rounded-2xl bg-taupe-950">
                        <div
                            bind:this={list}
                            {@attach edgeFade}
                            {@attach overlayScrollbar}
                            class="edge-fade max-h-96 overflow-y-auto [--bar-end:0.5rem] [--bar-start:2.25rem] [animation-name:none,none,none,edge-fade-bottom]!"
                        >
                            {#each years as { year, seasons: list } (year)}
                                <section aria-label={String(year)}>
                                    <h3 class="sticky top-0 z-10 flex h-9 items-center justify-between bg-taupe-950 px-3 text-xs">
                                        <span class="font-semibold text-taupe-200">{year}</span>
                                        <span class="text-taupe-400">{count(list.length, "season")}</span>
                                    </h3>
                                    <ul>
                                        {#each list as season (season.id)}
                                            {@render row(season)}
                                        {/each}
                                    </ul>
                                </section>
                            {/each}
                        </div>
                    </div>
                {/if}
            {/if}
        </div>

        <form {@attach attach} method="POST" class="flex flex-col gap-4">
            <div class="flex flex-col">
                <h3 class="text-sm font-semibold text-taupe-100">New season</h3>
                <p class="text-xs text-taupe-400">One per CWL round. Two in a month is fine.</p>
            </div>
            <div class="grid grid-cols-2 gap-3">
                <Field {form} name="month" label="Month">
                    {#snippet children(props)}
                        <Select
                            {...props}
                            options={MONTHS.map((month) => ({ label: month, value: month }))}
                            bind:value={$values.month}
                            disabled={$submitting}
                        />
                    {/snippet}
                </Field>
                <Field {form} name="year" label="Year">
                    {#snippet children(props)}
                        <Input {...props} type="number" bind:value={$values.year} disabled={$submitting} />
                    {/snippet}
                </Field>
            </div>
            <Field {form} name="name" label="Name" help="Leave it empty to use the month and year.">
                {#snippet children(props)}
                    <Input
                        {...props}
                        bind:value={$values.name}
                        placeholder={nextAvailableName(`${$values.month} ${$values.year ?? ""}`.trim())}
                        autocomplete="off"
                        disabled={$submitting}
                    />
                {/snippet}
            </Field>
            <FormError {form} />
            <SubmitButton {form} icon={SolarAdd} disabled={!seasons}>Add season</SubmitButton>
        </form>
    </div>
</Panel>

<Dialog
    bind:open={stopOpen}
    title="Stop CWL sign-ups?"
    description="Nobody can sign up until you tick a season again. Everyone who already did stays signed up."
    confirmText="Stop sign-ups"
    tone="danger"
    alert
    onConfirm={() => setCurrent(null)}
/>

{#if renaming}
    {#key renaming.id}
        <RenameSeasonDialog season={renaming} onRenamed={reloadSeasons} onClosed={() => (renaming = null)} />
    {/key}
{/if}
