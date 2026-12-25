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
    import type { NumberFilterOp, NumberFilterValue } from "./features";

    let { column }: { column: Column<any, any, any> } = $props();

    const OPS: Option[] = [
        { label: "Equals", value: "eq" },
        { label: "Does not equal", value: "ne" },
        { label: "Greater than", value: "gt" },
        { label: "Greater than or equal", value: "gte" },
        { label: "Less than", value: "lt" },
        { label: "Less than or equal", value: "lte" },
        { label: "Between", value: "between" },
        { label: "Blank", value: "blank" },
        { label: "Not blank", value: "notBlank" },
    ];

    // Anchored in the sticky header, which the table body host sits below.
    clearPopupHost();

    let open = $state(false);
    let current = $derived(column.getFilterValue() as NumberFilterValue | undefined);
    let op = $state<string>("eq");
    let a = $state<number | null>(null);
    let b = $state<number | null>(null);
    let needsValue = $derived(op !== "blank" && op !== "notBlank");

    $effect(() => {
        if (!open) return;
        op = current?.op ?? "eq";
        a = current?.a ?? null;
        b = current?.b ?? null;
    });

    function apply() {
        column.setFilterValue({ op: op as NumberFilterOp, a, b } satisfies NumberFilterValue);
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
        {#if needsValue}
            <Input type="number" placeholder={op === "between" ? "From" : "Value"} bind:value={a} onkeydown={onKeydown} />
            {#if op === "between"}
                <Input type="number" placeholder="To" bind:value={b} onkeydown={onKeydown} />
            {/if}
        {/if}
        <div class="flex justify-end gap-2 pt-1">
            <Button variant="ghost" size="sm" onclick={clear}>Clear</Button>
            <Button variant="success" size="sm" onclick={apply}>Apply</Button>
        </div>
    </div>
</RawPopup>
