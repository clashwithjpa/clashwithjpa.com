<script lang="ts">
    import { cn } from "#lib/utils.js";
    import { Switch } from "@ark-ui/svelte/switch";

    let {
        checked = $bindable(false),
        disabled = false,
        label,
        class: className = "",
        onCheckedChange,
        ...rest
    }: {
        checked?: boolean;
        disabled?: boolean;
        label?: string;
        class?: string;
        onCheckedChange?: (checked: boolean) => void;
        id?: string;
        name?: string;
        "aria-describedby"?: string;
        "aria-invalid"?: "true" | undefined;
    } = $props();
</script>

<Switch.Root
    {checked}
    {disabled}
    name={rest.name}
    ids={rest.id ? { hiddenInput: rest.id } : undefined}
    onCheckedChange={(details) => {
        checked = details.checked;
        onCheckedChange?.(details.checked);
    }}
    class={cn("group relative inline-flex shrink-0 cursor-pointer data-disabled:cursor-not-allowed data-disabled:opacity-50", className)}
>
    <Switch.Control
        class="flex h-7 w-12 items-center rounded-full bg-taupe-700 p-1 transition-colors duration-200 data-focus-visible:ring-2 data-focus-visible:ring-taupe-400/70 data-[state=checked]:bg-emerald-500"
    >
        <Switch.Thumb
            class="grid h-5 w-5 place-items-center rounded-full bg-taupe-300 text-emerald-600 transition-[translate,width,background-color] duration-300 ease-soft group-active:w-6 data-[state=checked]:translate-x-5 data-[state=checked]:bg-taupe-50 data-[state=checked]:text-emerald-600 data-[state=checked]:group-active:translate-x-4 motion-reduce:transition-none"
        >
            <svg viewBox="0 0 16 16" fill="none" class="size-3" aria-hidden="true">
                <path
                    d="M3.5 8.5 6.5 11.5 12.5 5"
                    pathLength="1"
                    stroke="currentColor"
                    stroke-width="2.4"
                    stroke-linecap="round"
                    stroke-linejoin="round"
                    class={cn("tick", checked && "[stroke-dashoffset:0]")}
                />
            </svg>
        </Switch.Thumb>
    </Switch.Control>
    <Switch.HiddenInput aria-label={label} aria-describedby={rest["aria-describedby"]} aria-invalid={rest["aria-invalid"]} />
</Switch.Root>
