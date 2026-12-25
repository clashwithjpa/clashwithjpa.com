<script lang="ts">
    import { tapAway } from "#lib/components/ui/tapAway.js";
    import { cn } from "#lib/utils.js";
    import { DateInput, useDateInput } from "@ark-ui/svelte/date-input";
    import { DatePicker, parseDate, useDatePicker } from "@ark-ui/svelte/date-picker";
    import { Portal } from "@ark-ui/svelte/portal";
    import { tick } from "svelte";
    import SolarAltArrowLeft from "~icons/solar/alt-arrow-left-linear";
    import SolarAltArrowRight from "~icons/solar/alt-arrow-right-linear";
    import SolarCalendar from "~icons/solar/calendar-bold-duotone";
    import { FIELD_BUTTON, FIELD_WITHIN } from "./field";

    type DateLike = string | Date | null | undefined;
    type Day = DatePicker.DateValue;

    let {
        value = $bindable(null),
        min,
        max,
        id,
        name,
        disabled = false,
        class: className,
        ...rest
    }: {
        value?: Date | null;
        min?: DateLike;
        max?: DateLike;
        id?: string;
        name?: string;
        disabled?: boolean;
        class?: string;
        "aria-invalid"?: "true" | undefined;
        "aria-describedby"?: string;
    } = $props();

    const uid = $props.id();
    const toDate = (days: Day[]) => (days[0] ? new Date(days[0].year, days[0].month - 1, days[0].day) : null);
    // Ark keeps the old date when one part is cleared, while `value` goes to null.
    let held = $state.raw<Day[]>([]);
    const days = $derived(value ? [parseDate(value)] : held);
    const commit = (details: { value: Day[] }) => {
        held = [];
        value = toDate(details.value);
    };

    // Re-picking the held day is no change to Ark, so blank it first.
    const pick = async (details: { value: Day[] }) => {
        if (held.length) {
            held = [];
            await tick();
        }
        commit(details);
    };

    const picker = useDatePicker(() => ({
        id: `${uid}-picker`,
        value: value ? [parseDate(value)] : [],
        disabled,
        min: min ? parseDate(min) : undefined,
        max: max ? parseDate(max) : undefined,
        onValueChange: pick,
    }));
    const input = useDateInput(() => ({
        id: id ?? `${uid}-input`,
        name,
        disabled,
        value: days,
        invalid: rest["aria-invalid"] === "true",
        onValueChange: commit,
    }));

    const away = tapAway(() => picker().setOpen(false));

    const incomplete = $derived(
        input()
            .getSegments()
            .some((segment) => segment.isPlaceholder),
    );
    $effect(() => {
        if (incomplete && value) {
            held = days;
            value = null;
        } else if (!incomplete && !value && held.length) commit({ value: held });
    });

    const CELL =
        "tap grid place-items-center text-sm text-taupe-200 outline-none hover:bg-taupe-700 hover:text-taupe-50 focus-visible:ring-2 focus-visible:ring-taupe-400/70 data-disabled:pointer-events-none data-disabled:opacity-35 data-selected:bg-taupe-100 data-selected:font-semibold data-selected:text-taupe-950";
</script>

{#snippet controls(fixed = false)}
    <DatePicker.ViewControl class="flex items-center justify-between gap-4">
        <DatePicker.PrevTrigger class={FIELD_BUTTON}><SolarAltArrowLeft class="size-4" /></DatePicker.PrevTrigger>
        <DatePicker.ViewTrigger
            disabled={fixed}
            class="tap rounded-xl px-3 py-1.5 text-sm font-medium text-taupe-100 outline-none hover:bg-taupe-700 focus-visible:ring-2 focus-visible:ring-taupe-400/70 disabled:cursor-default disabled:hover:bg-transparent"
        >
            <DatePicker.RangeText />
        </DatePicker.ViewTrigger>
        <DatePicker.NextTrigger class={FIELD_BUTTON}><SolarAltArrowRight class="size-4" /></DatePicker.NextTrigger>
    </DatePicker.ViewControl>
{/snippet}

{#snippet grid(rows: { label: string; value: number }[][])}
    <DatePicker.Table class="w-full border-collapse">
        <DatePicker.TableBody class="flex flex-col gap-2">
            {#each rows as row, i (i)}
                <DatePicker.TableRow class="flex gap-2">
                    {#each row as cell (cell.value)}
                        <DatePicker.TableCell class="flex-1 p-0" value={cell.value}>
                            <DatePicker.TableCellTrigger class={cn(CELL, "h-10 w-full rounded-2xl")}>{cell.label}</DatePicker.TableCellTrigger>
                        </DatePicker.TableCell>
                    {/each}
                </DatePicker.TableRow>
            {/each}
        </DatePicker.TableBody>
    </DatePicker.Table>
{/snippet}

<DateInput.RootProvider value={input} class={cn("w-full", className)}>
    <DatePicker.RootProvider value={picker}>
        <DatePicker.Control
            class={cn(
                "flex h-10 w-full min-w-0 items-center justify-between rounded-2xl bg-taupe-800 pr-1 pl-3 text-sm text-taupe-50 transition-[background-color,box-shadow] duration-200 hover:bg-taupe-700/70",
                FIELD_WITHIN,
                rest["aria-invalid"] && "ring-2 ring-red-400/60",
            )}
            aria-describedby={rest["aria-describedby"]}
        >
            <DateInput.Control>
                <DateInput.SegmentGroup class="flex items-center">
                    <DateInput.SegmentContext>
                        {#snippet render(segment)}
                            <DateInput.Segment
                                {segment}
                                class="rounded-md px-1 py-0.5 tabular-nums outline-none focus:bg-taupe-600 data-placeholder-shown:text-taupe-500 data-[type=literal]:px-0 data-[type=literal]:text-taupe-500"
                            />
                        {/snippet}
                    </DateInput.SegmentContext>
                </DateInput.SegmentGroup>
            </DateInput.Control>
            <DatePicker.Trigger class={FIELD_BUTTON} aria-label="Open calendar"><SolarCalendar class="size-4.5" /></DatePicker.Trigger>
        </DatePicker.Control>
        <Portal>
            <DatePicker.Positioner>
                <DatePicker.Content
                    class="pop-panel z-9999 w-80 rounded-3xl bg-taupe-800 p-4 text-taupe-50 shadow-2xl shadow-black/40 outline-none"
                    {@attach away}
                >
                    <DatePicker.View view="day" class="flex flex-col gap-3">
                        <DatePicker.Context>
                            {#snippet render(api)}
                                {@render controls()}
                                <DatePicker.Table class="w-full border-collapse">
                                    <DatePicker.TableHead>
                                        <DatePicker.TableRow class="flex justify-between pb-1">
                                            {#each api().weekDays as weekDay (weekDay.long)}
                                                <DatePicker.TableHeader class="w-9 text-center text-xs font-medium text-taupe-400">
                                                    {weekDay.short}
                                                </DatePicker.TableHeader>
                                            {/each}
                                        </DatePicker.TableRow>
                                    </DatePicker.TableHead>
                                    <DatePicker.TableBody class="flex flex-col gap-1">
                                        {#each api().weeks as week, i (i)}
                                            <DatePicker.TableRow class="flex justify-between">
                                                {#each week as day (day.toString())}
                                                    <DatePicker.TableCell class="p-0" value={day}>
                                                        <DatePicker.TableCellTrigger
                                                            class={cn(
                                                                CELL,
                                                                "size-9 rounded-xl data-outside-range:pointer-events-none data-outside-range:opacity-35 data-today:not-data-selected:text-sky-400",
                                                            )}
                                                        >
                                                            {day.day}
                                                        </DatePicker.TableCellTrigger>
                                                    </DatePicker.TableCell>
                                                {/each}
                                            </DatePicker.TableRow>
                                        {/each}
                                    </DatePicker.TableBody>
                                </DatePicker.Table>
                            {/snippet}
                        </DatePicker.Context>
                    </DatePicker.View>
                    <DatePicker.View view="month" class="flex flex-col gap-3">
                        <DatePicker.Context>
                            {#snippet render(api)}
                                {@render controls()}
                                {@render grid(api().getMonthsGrid({ columns: 4, format: "short" }))}
                            {/snippet}
                        </DatePicker.Context>
                    </DatePicker.View>
                    <DatePicker.View view="year" class="flex flex-col gap-3">
                        <DatePicker.Context>
                            {#snippet render(api)}
                                {@render controls(true)}
                                {@render grid(api().getYearsGrid({ columns: 4 }))}
                            {/snippet}
                        </DatePicker.Context>
                    </DatePicker.View>
                </DatePicker.Content>
            </DatePicker.Positioner>
        </Portal>
    </DatePicker.RootProvider>
    <DateInput.HiddenInput />
</DateInput.RootProvider>
