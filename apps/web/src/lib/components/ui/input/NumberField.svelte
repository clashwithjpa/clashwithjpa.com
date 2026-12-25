<script lang="ts">
    import { cn } from "#lib/utils.js";
    import { NumberInput } from "@ark-ui/svelte/number-input";
    import type { HTMLInputAttributes } from "svelte/elements";
    import SolarAltArrowDown from "~icons/solar/alt-arrow-down-linear";
    import SolarAltArrowUp from "~icons/solar/alt-arrow-up-linear";
    import { FIELD } from "./field";

    let {
        ref = $bindable(null),
        value = $bindable(),
        min,
        max,
        step,
        disabled = false,
        class: className,
        ...rest
    }: Omit<HTMLInputAttributes, "value" | "min" | "max" | "step" | "disabled"> & {
        ref?: HTMLElement | null;
        value?: number | string | null;
        min?: number;
        max?: number;
        step?: number;
        disabled?: boolean;
    } = $props();

    const parse = (input: unknown) => (input == null || input === "" || Number.isNaN(Number(input)) ? null : Number(input));

    // Raw text, or a half-typed "1." would become "1".
    let text = $state("");
    $effect.pre(() => {
        const next = parse(value);
        if (next !== parse(text)) text = next === null ? "" : String(next);
    });
</script>

<NumberInput.Root
    value={text}
    onValueChange={(details) => {
        text = details.value;
        value = parse(details.value);
    }}
    {min}
    {max}
    {step}
    {disabled}
    invalid={text === "" ? false : undefined}
    ids={rest.id ? { input: rest.id } : undefined}
    formatOptions={{ useGrouping: false, maximumFractionDigits: 6 }}
    class={cn("relative w-full", className)}
>
    <NumberInput.Input bind:ref {...rest} class={cn(FIELD, "pr-10 pl-4 tabular-nums")} />
    <NumberInput.Control class="absolute inset-y-1 right-1 flex w-8 flex-col gap-px overflow-hidden rounded-xl text-taupe-400">
        <NumberInput.IncrementTrigger
            class="tap grid flex-1 place-items-center rounded-md hover:bg-taupe-600 hover:text-taupe-50 disabled:opacity-30"
            aria-label="Increase"
        >
            <SolarAltArrowUp class="size-3" />
        </NumberInput.IncrementTrigger>
        <NumberInput.DecrementTrigger
            class="tap grid flex-1 place-items-center rounded-md hover:bg-taupe-600 hover:text-taupe-50 disabled:opacity-30"
            aria-label="Decrease"
        >
            <SolarAltArrowDown class="size-3" />
        </NumberInput.DecrementTrigger>
    </NumberInput.Control>
</NumberInput.Root>
