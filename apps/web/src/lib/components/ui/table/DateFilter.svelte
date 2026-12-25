<script lang="ts">
    /* oxlint-disable typescript/no-explicit-any */
    import Button from "#lib/components/ui/Button.svelte";
    import Input from "#lib/components/ui/Input.svelte";
    import RawPopup from "#lib/components/ui/RawPopup.svelte";
    import Select, { type Option } from "#lib/components/ui/Select.svelte";
    import { cn } from "#lib/utils.js";
    import type { Column } from "@tanstack/svelte-table";
    import SolarFilterFilled from "~icons/solar/filter-bold";
    import SolarFilter from "~icons/solar/filter-linear";
    import { clearPopupHost } from "../popupHost";
    import { localDay, type DateFilterOp, type DateFilterValue } from "./features";

    let { column }: { column: Column<any, any, any> } = $props();

    const OPS: Option[] = [
        { label: "In the last", value: "last" },
        { label: "On", value: "on" },
        { label: "Before", value: "before" },
        { label: "After", value: "after" },
        { label: "Between", value: "between" },
    ];

    clearPopupHost();

    let open = $state(false);
    let current = $derived(column.getFilterValue() as DateFilterValue | undefined);
    let op = $state<string>("last");
    let a = $state<Date | null>(null);
    let b = $state<Date | null>(null);
    let days = $state<number | null>(null);
    const today = new Date();
    const fromDay = (day: string) => {
        const [y, m, d] = day.split("-").map(Number);
        return new Date(y!, m! - 1, d!);
    };

    // Runs before the popup's inputs mount, since they only read their date once.
    $effect.pre(() => {
        if (!open) return;
        op = current?.op ?? "last";
        a = current?.a ? fromDay(current.a) : null;
        b = current?.b ? fromDay(current.b) : null;
        days = current?.days ?? null;
    });

    function apply() {
        column.setFilterValue({
            op: op as DateFilterOp,
            a: a ? localDay(a) : null,
            b: b ? localDay(b) : null,
            days: days && days > 0 ? days : null,
        } satisfies DateFilterValue);
        open = false;
    }

    function clear() {
        column.setFilterValue(undefined);
        open = false;
    }

    function onKeydown(e: KeyboardEvent) {
        if (e.key === "Enter") apply();
    }
</script>

<RawPopup bind:open placement="bottom-end" label="Filter column" class="rounded-xl hover:bg-taupe-800" maxWidth="w-64" contentClass="p-3">
    {#snippet trigger()}
        <span class={cn("grid size-7 place-items-center transition-colors hover:text-taupe-50", current ? "text-sky-400" : "text-taupe-400")}>
            {#if current}
                <SolarFilterFilled class="size-3.5" />
            {:else}
                <SolarFilter class="size-3.5" />
            {/if}
        </span>
    {/snippet}

    <div class="flex flex-col gap-2 text-sm font-normal">
        <Select options={OPS} bind:value={op} />
        {#if op === "last"}
            <div class="flex items-center gap-2">
                <Input type="number" placeholder="Days" min={1} bind:value={days} onkeydown={onKeydown} />
                <span class="shrink-0 text-taupe-400">days</span>
            </div>
        {:else}
            <Input type="date" max={today} bind:value={a} />
            {#if op === "between"}
                <Input type="date" max={today} bind:value={b} />
            {/if}
        {/if}
        <div class="flex justify-end gap-2 pt-1">
            <Button variant="ghost" size="sm" onclick={clear}>Clear</Button>
            <Button variant="success" size="sm" onclick={apply}>Apply</Button>
        </div>
    </div>
</RawPopup>
