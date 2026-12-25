<script lang="ts" module>
    import type { Component } from "svelte";
    import type { Tone } from "./tones";

    export type Option = { label: string; value: string; icon?: Component | string; color?: string; tone?: Tone; hint?: string };
</script>

<script lang="ts">
    import { cn } from "#lib/utils.js";
    import { overlayScrollbar } from "#lib/utils/overlayScrollbar.js";
    import { createListCollection } from "@ark-ui/svelte/collection";
    import { Combobox } from "@ark-ui/svelte/combobox";
    import { Portal } from "@ark-ui/svelte/portal";
    import SolarAltArrowDown from "~icons/solar/alt-arrow-down-linear";
    import SolarCheck from "~icons/solar/check-linear";
    import Icon from "./Icon.svelte";
    import { FIELD_WITHIN } from "./input/field";
    import { OPTION, POPUP, usePopupLayer } from "./popup";
    import { tapAway } from "./tapAway";
    import { TONE } from "./tones";

    let {
        value = $bindable(),
        options = [],
        placeholder = "Select an option",
        class: className = "",
        triggerClass = "",
        disabled = false,
        open = $bindable(false),
        onValueChange,
        ...rest
    }: {
        open?: boolean;
        value?: string;
        options: Option[];
        placeholder?: string;
        class?: string;
        triggerClass?: string;
        disabled?: boolean;
        onValueChange?: (value: string) => void;
        id?: string;
        name?: string;
        "aria-label"?: string;
        "aria-invalid"?: "true" | undefined;
        "aria-describedby"?: string;
    } = $props();

    const SEARCH_FROM = 9;

    const searchable = $derived(options.length >= SEARCH_FROM);

    const popup = usePopupLayer();
    const away = tapAway(() => (open = false));
    let input = $state<HTMLInputElement | null>(null);
    let query = $state("");

    const matches = $derived.by(() => {
        const q = query.trim().toLowerCase();
        return q ? options.filter((o) => o.label.toLowerCase().includes(q) || o.hint?.toLowerCase().includes(q)) : options;
    });
    const collection = $derived(createListCollection({ items: matches, itemToString: (o) => o.label, itemToValue: (o) => o.value }));
    const selected = $derived(options.find((o) => o.value === value));
    let text = $derived(selected?.label ?? "");

    $effect(() => {
        if (!open) {
            query = "";
            text = selected?.label ?? "";
            return;
        }
        const frame = requestAnimationFrame(() => {
            input?.focus({ preventScroll: true });
            if (searchable) input?.select();
        });
        return () => cancelAnimationFrame(frame);
    });
</script>

{#snippet chip(option: Option & { tone: Tone })}
    <span class={cn("flex w-fit min-w-0 items-center gap-1.5 rounded-lg px-2 py-0.5 text-xs font-medium", TONE[option.tone])}>
        {#if option.icon && typeof option.icon !== "string"}
            <option.icon class="size-3.5 shrink-0" />
        {/if}
        <span class="truncate">{option.label}</span>
    </span>
{/snippet}

{#snippet marker(option: Option)}
    {#if typeof option.icon === "string"}
        {#if option.icon.includes("http")}
            <img src={option.icon} alt="" class="size-5 shrink-0 object-contain" loading="lazy" />
        {:else}
            <Icon name={option.icon} class="size-5 shrink-0" />
        {/if}
    {:else if option.icon}
        <option.icon class="size-5 shrink-0" />
    {:else if option.color}
        <span class="grid size-5 shrink-0 place-items-center">
            <span class="size-3 rounded-full" style:background-color={option.color}></span>
        </span>
    {/if}
{/snippet}

<Combobox.Root
    {collection}
    {disabled}
    bind:open
    value={value ? [value] : []}
    inputValue={text}
    onInputValueChange={(details) => {
        text = details.inputValue;
        if (details.reason === "input-change") query = details.inputValue;
    }}
    onValueChange={(details) => {
        const next = details.value[0];
        if (next === undefined || next === value) return;
        value = next;
        onValueChange?.(next);
    }}
    ids={rest.id ? { input: rest.id } : undefined}
    inputBehavior="autohighlight"
    openOnClick
    lazyMount
    unmountOnExit
    positioning={{ placement: "bottom-start", gutter: 8, sameWidth: false, ...popup.positioning }}
    class={cn("w-full min-w-0", className)}
>
    <Combobox.Control
        class={cn(
            "relative flex h-10 w-full items-center gap-2 rounded-2xl bg-taupe-800 pr-1 pl-4 text-sm text-taupe-50 transition-[background-color,box-shadow] duration-200 hover:bg-taupe-700/70",
            FIELD_WITHIN,
            triggerClass,
        )}
    >
        {const toned = $derived(!query && selected?.tone ? { ...selected, tone: selected.tone } : null)}
        {#if toned}
            <span class="pointer-events-none absolute inset-0 flex items-center pr-9 pl-[inherit]" aria-hidden="true">{@render chip(toned)}</span>
        {:else if selected && !query}
            {@render marker(selected)}
        {/if}
        <Combobox.Input
            bind:ref={input as HTMLElement | null}
            {placeholder}
            name={rest.name}
            aria-label={rest["aria-label"]}
            aria-invalid={rest["aria-invalid"]}
            aria-describedby={rest["aria-describedby"]}
            inputmode={searchable ? "text" : "none"}
            readonly={!searchable}
            autocomplete="off"
            class={cn(
                "h-full w-full min-w-0 cursor-pointer truncate border-0 bg-transparent p-0 text-sm text-taupe-50 shadow-none outline-none selection:bg-sky-500/30 placeholder:text-taupe-500 focus:ring-0 disabled:cursor-not-allowed",
                searchable ? "focus:cursor-text" : "caret-transparent select-none",
                toned && "opacity-0",
            )}
        />
        <Combobox.Trigger
            class="group grid size-8 shrink-0 cursor-pointer place-items-center text-taupe-400 outline-none disabled:cursor-not-allowed"
            aria-label="Show options"
        >
            <SolarAltArrowDown class="size-4 transition-transform duration-250 ease-smooth group-data-[state=open]:rotate-180" />
        </Combobox.Trigger>
    </Combobox.Control>

    <!-- Cells mount before the table binds its scroll element. -->
    {#key popup.container}
        <Portal container={popup.container}>
            <Combobox.Positioner>
                <Combobox.Content
                    class={cn(
                        POPUP,
                        "max-h-[min(20rem,calc(var(--available-height)-1rem))] w-max max-w-(--available-width) min-w-(--reference-width) overflow-y-auto overscroll-contain p-1.5",
                        popup.layer,
                    )}
                    {@attach away}
                    {@attach overlayScrollbar}
                >
                    {#each matches as option (option.value)}
                        <Combobox.Item item={option} class={OPTION}>
                            {#if option.tone}
                                <Combobox.ItemText class="min-w-0">{@render chip({ ...option, tone: option.tone })}</Combobox.ItemText>
                            {:else}
                                {@render marker(option)}
                                <Combobox.ItemText class="min-w-0 truncate">{option.label}</Combobox.ItemText>
                            {/if}
                            {#if option.hint}
                                <span class="ml-auto shrink-0 pl-4 text-xs text-taupe-500">{option.hint}</span>
                            {/if}
                            <Combobox.ItemIndicator class={cn("shrink-0 text-emerald-400", !option.hint && "ml-auto pl-2")}>
                                <SolarCheck class="size-4" />
                            </Combobox.ItemIndicator>
                        </Combobox.Item>
                    {/each}
                    {#if matches.length === 0}
                        <p class="px-3 py-2 text-sm text-taupe-400">No options found</p>
                    {/if}
                </Combobox.Content>
            </Combobox.Positioner>
        </Portal>
    {/key}
</Combobox.Root>
