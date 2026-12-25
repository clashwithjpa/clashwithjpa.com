<script lang="ts">
    /* oxlint-disable typescript/no-explicit-any */
    import { cn, type WithElementRef } from "#lib/utils.js";
    import type { HTMLInputAttributes } from "svelte/elements";
    import DateField from "./input/DateField.svelte";
    import { FIELD } from "./input/field";
    import NumberField from "./input/NumberField.svelte";
    import PasswordField from "./input/PasswordField.svelte";
    import SearchField from "./input/SearchField.svelte";

    type Props = WithElementRef<
        Omit<HTMLInputAttributes, "min" | "max"> & {
            files?: FileList;
            min?: string | number | Date | null;
            max?: string | number | Date | null;
            // Radio only. `bind:group` can't cross a component boundary, so the value is written back here instead.
            group?: any;
        }
    >;

    let {
        ref = $bindable(null),
        value = $bindable(),
        checked = $bindable(),
        group = $bindable(),
        type,
        files = $bindable(),
        class: className,
        min,
        max,
        ...rest
    }: Props = $props();

    function selectRadio(event: Event) {
        group = value;
        (rest.onchange as ((e: Event) => void) | undefined)?.(event);
    }
</script>

{#if type === "number"}
    <NumberField bind:ref bind:value min={min as number} max={max as number} class={className as string} {...rest as any} />
{:else if type === "password"}
    <PasswordField bind:ref bind:value class={className as string} {...rest as any} />
{:else if type === "search"}
    <SearchField bind:ref bind:value class={className as string} {...rest as any} />
{:else if type === "date"}
    <DateField bind:value min={min as Date} max={max as Date} class={className as string} {...rest as any} />
{:else if type === "file"}
    <input
        bind:this={ref}
        type="file"
        bind:files
        bind:value
        class={cn(
            FIELD,
            "h-auto py-2 pr-4 pl-2 file:mr-3 file:rounded-xl file:border-0 file:bg-taupe-700 file:px-3 file:py-1 file:text-xs file:text-taupe-100",
            className,
        )}
        {...rest}
    />
{:else if type === "checkbox"}
    <span class={cn("relative isolate grid size-5 shrink-0 place-items-center", className)}>
        <input
            bind:this={ref}
            type="checkbox"
            bind:checked
            class="peer absolute -inset-1.5 z-10 m-0 size-auto cursor-pointer opacity-0 disabled:cursor-not-allowed"
            {...rest}
        />
        <span
            class="pointer-events-none absolute inset-0 rounded-md bg-taupe-700 transition-colors duration-200 peer-checked:bg-emerald-500 peer-indeterminate:bg-emerald-500 peer-focus-visible:ring-2 peer-focus-visible:ring-taupe-400/70 peer-disabled:opacity-50 peer-aria-invalid:ring-2 peer-aria-invalid:ring-red-400/60"
        ></span>
        <svg
            viewBox="0 0 16 16"
            fill="none"
            class="pointer-events-none relative size-3.5 text-taupe-950 peer-checked:[&_.check]:[stroke-dashoffset:0] peer-indeterminate:[&_.check]:[stroke-dashoffset:1] peer-indeterminate:[&_.dash]:[stroke-dashoffset:0]"
            stroke="currentColor"
            stroke-width="2.4"
            stroke-linecap="round"
            stroke-linejoin="round"
            aria-hidden="true"
        >
            <path d="M3.5 8.5 6.5 11.5 12.5 5" pathLength="1" class="check tick" />
            <path d="M4 8H12" pathLength="1" class="dash tick" />
        </svg>
    </span>
{:else if type === "radio"}
    <span class={cn("relative isolate grid size-5 shrink-0 place-items-center", className)}>
        <input
            bind:this={ref}
            type="radio"
            {value}
            checked={group !== undefined ? group === value : checked}
            class="peer absolute -inset-1.5 z-10 m-0 size-auto cursor-pointer opacity-0 disabled:cursor-not-allowed"
            {...rest}
            onchange={selectRadio}
        />
        <span
            class="pointer-events-none absolute inset-0 rounded-full bg-taupe-700 transition-colors duration-200 peer-checked:bg-emerald-500 peer-focus-visible:ring-2 peer-focus-visible:ring-taupe-400/70 peer-disabled:opacity-50"
        ></span>
        <span
            class="pointer-events-none relative size-2 scale-0 rounded-full bg-taupe-950 transition-transform duration-300 ease-soft peer-checked:scale-100"
        ></span>
    </span>
{:else}
    <input bind:this={ref} {type} bind:value class={cn(FIELD, "px-4", className)} {...rest} />
{/if}
