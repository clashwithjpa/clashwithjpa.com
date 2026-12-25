<script lang="ts">
    import { cn } from "#lib/utils.js";
    import { PasswordInput } from "@ark-ui/svelte/password-input";
    import type { HTMLInputAttributes } from "svelte/elements";
    import SolarEye from "~icons/solar/eye-bold-duotone";
    import SolarEyeClosed from "~icons/solar/eye-closed-bold-duotone";
    import { FIELD, FIELD_BUTTON } from "./field";

    let {
        ref = $bindable(null),
        value = $bindable(),
        disabled = false,
        class: className,
        autocomplete = "off",
        ...rest
    }: Omit<HTMLInputAttributes, "value" | "disabled" | "autocomplete"> & {
        ref?: HTMLElement | null;
        value?: string;
        disabled?: boolean;
        autocomplete?: "current-password" | "new-password" | "off";
    } = $props();
</script>

<PasswordInput.Root
    {disabled}
    autoComplete={autocomplete === "off" ? undefined : autocomplete}
    ignorePasswordManagers={autocomplete === "off"}
    ids={rest.id ? { input: rest.id } : undefined}
    class={cn("w-full", className)}
>
    <PasswordInput.Control class="relative flex items-center">
        <PasswordInput.Input bind:ref bind:value {...rest} class={cn(FIELD, "pr-11 pl-4")} />
        <PasswordInput.VisibilityTrigger class={cn(FIELD_BUTTON, "absolute! right-1")}>
            <PasswordInput.Indicator>
                <SolarEye class="size-4.5" />
                {#snippet fallback()}
                    <SolarEyeClosed class="size-4.5" />
                {/snippet}
            </PasswordInput.Indicator>
        </PasswordInput.VisibilityTrigger>
    </PasswordInput.Control>
</PasswordInput.Root>
