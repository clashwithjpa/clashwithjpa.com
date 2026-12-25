<script lang="ts">
    /* oxlint-disable typescript/no-explicit-any */
    import Button from "#lib/components/ui/Button.svelte";
    import Input from "#lib/components/ui/Input.svelte";
    import RawPopup from "#lib/components/ui/RawPopup.svelte";
    import { cn } from "#lib/utils.js";
    import { overlayScrollbar } from "#lib/utils/overlayScrollbar.js";
    import type { Column } from "@tanstack/svelte-table";
    import SolarFilterFilled from "~icons/solar/filter-bold";
    import SolarFilter from "~icons/solar/filter-linear";
    import { clearPopupHost } from "../popupHost";

    type SetOption = { value: string; label: string; count: number; image?: string | null };

    let { column, getOptions }: { column: Column<any, any, any>; getOptions: () => SetOption[] } = $props();

    // Anchored in the sticky header, which the table body host sits below.
    clearPopupHost();

    let open = $state(false);
    let search = $state("");
    let selected = $derived((column.getFilterValue() as string[] | undefined) ?? []);
    // Only computed while open, and kept after closing so the list doesn't empty out and resize the popup during its exit animation.
    let options = $state<SetOption[]>([]);
    let visible = $derived(search.trim() ? options.filter((o) => o.label.toLowerCase().includes(search.trim().toLowerCase())) : options);

    $effect(() => {
        if (!open) return;
        options = getOptions();
    });

    $effect(() => {
        if (open) search = "";
    });

    function toggle(value: string) {
        const next = selected.includes(value) ? selected.filter((v) => v !== value) : [...selected, value];
        column.setFilterValue(next.length ? next : undefined);
    }

    function selectVisible() {
        column.setFilterValue([...new Set([...selected, ...visible.map((o) => o.value)])]);
    }

    function clear() {
        column.setFilterValue(undefined);
    }
</script>

<RawPopup bind:open placement="bottom-end" label="Filter column" class="rounded-xl hover:bg-taupe-800" maxWidth="w-72" contentClass="p-2">
    {#snippet trigger()}
        <span class={cn("grid size-7 place-items-center transition-colors hover:text-taupe-50", selected.length ? "text-sky-400" : "text-taupe-400")}>
            {#if selected.length}
                <SolarFilterFilled class="size-3.5" />
            {:else}
                <SolarFilter class="size-3.5" />
            {/if}
        </span>
    {/snippet}

    <div class="flex flex-col gap-2 text-sm font-normal">
        {#if options.length > 8}
            <Input type="search" placeholder="Search…" bind:value={search} />
        {/if}
        <div class="relative -mr-2">
            <div {@attach overlayScrollbar} class="flex max-h-72 flex-col overflow-y-auto pr-2">
                {#each visible as option (option.value)}
                    <label class="flex cursor-pointer items-center gap-2 rounded-xl px-2 py-1.5 transition-colors hover:bg-taupe-700/40">
                        <Input type="checkbox" checked={selected.includes(option.value)} onchange={() => toggle(option.value)} />
                        {#if option.image}<img src={option.image} alt="" class="size-5 shrink-0 object-contain" loading="lazy" />{/if}
                        <span class={cn("min-w-0 flex-1 truncate", option.value === "" ? "text-taupe-400 italic" : "text-taupe-200")}>
                            {option.label}
                        </span>
                        <span class="shrink-0 text-xs text-taupe-500">{option.count}</span>
                    </label>
                {:else}
                    <p class="py-2 text-center text-taupe-400">No matches</p>
                {/each}
            </div>
        </div>
        <div class="flex items-center justify-between gap-2 px-1">
            <span class="text-xs text-taupe-400">{selected.length ? `${selected.length} selected` : "Showing all"}</span>
            <div class="flex gap-2">
                <Button variant="ghost" size="sm" disabled={visible.length === 0} onclick={selectVisible}>Select all</Button>
                <Button variant="ghost" size="sm" disabled={!selected.length} onclick={clear}>Clear</Button>
            </div>
        </div>
    </div>
</RawPopup>
