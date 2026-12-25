<script lang="ts" generics="T extends Record<string, unknown>, U extends FormPath<T>">
    import { cn } from "#lib/utils.js";
    import { Control, Description, FieldErrors, Label, Field as SnapField } from "formsnap";
    import type { Snippet } from "svelte";
    import { slide } from "svelte/transition";
    import type { FormPath, SuperForm } from "sveltekit-superforms";

    type ControlProps = {
        id: string;
        name: string;
        "aria-invalid": "true" | undefined;
        "aria-describedby": string | undefined;
        "aria-required": "true" | undefined;
    };

    let {
        form,
        name,
        label,
        help,
        inline = false,
        class: className = "",
        children,
    }: {
        form: SuperForm<T>;
        name: U;
        label: string;
        help?: string | Snippet;
        inline?: boolean;
        class?: string;
        children: Snippet<[ControlProps]>;
    } = $props();
</script>

{#snippet helpText()}
    {#if help}
        <Description class="text-xs text-taupe-400">
            {#if typeof help === "string"}{help}{:else}{@render help()}{/if}
        </Description>
    {/if}
{/snippet}

<SnapField {form} {name}>
    {#snippet children({ errors })}
        <div class={cn("flex min-w-0 flex-col gap-1.5", className)}>
            <Control>
                {#snippet children({ props })}
                    {#if inline}
                        <div class="flex items-center justify-between gap-4">
                            <div class="flex min-w-0 flex-col gap-0.5">
                                <Label class="cursor-pointer text-sm font-medium text-taupe-100">{label}</Label>
                                {@render helpText()}
                            </div>
                            {@render control(props as unknown as ControlProps)}
                        </div>
                    {:else}
                        <Label class="w-fit text-sm font-medium text-taupe-200">{label}</Label>
                        {@render control(props as unknown as ControlProps)}
                    {/if}
                {/snippet}
            </Control>
            {#if errors.length}
                <div transition:slide={{ duration: 160 }}>
                    <FieldErrors class="text-xs text-red-400" />
                </div>
            {:else if !inline}
                {@render helpText()}
            {/if}
        </div>
    {/snippet}
</SnapField>

{#snippet control(props: ControlProps)}
    {@render children(props)}
{/snippet}
