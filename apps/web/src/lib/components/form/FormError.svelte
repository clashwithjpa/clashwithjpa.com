<script lang="ts">
    import { slide } from "svelte/transition";
    import type { SuperForm } from "sveltekit-superforms";
    import SolarDangerCircle from "~icons/solar/danger-circle-bold-duotone";

    // oxlint-disable-next-line typescript/no-explicit-any
    let { form }: { form: SuperForm<any> } = $props();
    const { errors } = $derived(form);
    const messages = $derived(($errors as { _errors?: string[] })._errors ?? []);
</script>

{#if messages.length}
    <div
        class="flex items-start gap-2.5 rounded-2xl bg-red-500/20 px-3.5 py-2.5 text-sm text-red-400"
        role="alert"
        data-form-error
        transition:slide={{ duration: 160 }}
    >
        <SolarDangerCircle class="size-5 shrink-0" />
        <span>{messages.join(" ")}</span>
    </div>
{/if}
