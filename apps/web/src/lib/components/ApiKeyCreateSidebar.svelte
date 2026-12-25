<script lang="ts">
    import Field from "#lib/components/form/Field.svelte";
    import FormError from "#lib/components/form/FormError.svelte";
    import { spaForm } from "#lib/components/form/spaForm.js";
    import SubmitButton from "#lib/components/form/SubmitButton.svelte";
    import Button from "#lib/components/ui/Button.svelte";
    import Input from "#lib/components/ui/Input.svelte";
    import LevelSlider from "#lib/components/ui/LevelSlider.svelte";
    import Toggle from "#lib/components/ui/Toggle.svelte";
    import { TONE, TONE_TEXT } from "#lib/components/ui/tones.js";
    import { SCOPE_LABELS, scopesUpTo } from "#lib/config/apiKeys.js";
    import { errorMessage } from "#lib/utils.js";
    import { Clipboard } from "@ark-ui/svelte/clipboard";
    import { statement, type JpaPermission } from "@repo/auth-shared";
    import { createApiKey } from "@repo/clashofclans-client";
    import { slide } from "svelte/transition";
    import { z } from "zod";
    import SolarAdd from "~icons/solar/add-linear";
    import SolarCheck from "~icons/solar/check-linear";
    import SolarCopy from "~icons/solar/copy-linear";
    import SolarDangerTriangle from "~icons/solar/danger-triangle-bold-duotone";

    let {
        availableScopes,
        createdKey = $bindable(null),
        onCreated,
        onClose,
    }: {
        availableScopes: JpaPermission[];
        createdKey?: string | null;
        onCreated: () => void;
        onClose: () => void;
    } = $props();

    function daysFromNow(days: number) {
        const now = new Date();
        return new Date(now.getFullYear(), now.getMonth(), now.getDate() + days);
    }
    const minDate = daysFromNow(1);
    const maxDate = daysFromNow(364);

    function expiryIssue({ neverExpires, expiresOn }: { neverExpires: boolean; expiresOn: Date | null }) {
        if (neverExpires) return null;
        if (!expiresOn) return "Enter a full date, or let the key never expire";
        if (expiresOn < minDate) return "Pick a day from tomorrow on";
        return expiresOn > maxDate ? "A key can last 364 days at most" : null;
    }

    const schema = z
        .object({
            name: z.string().trim().min(1, "Give the key a name so you can recognise it later").max(64).default(""),
            scope: z.enum(statement.jpa).default("apply"),
            neverExpires: z.boolean().default(true),
            expiresOn: z.date().nullable().default(null),
        })
        .refine((data) => !expiryIssue(data), {
            path: ["expiresOn"],
            error: ({ input }) => expiryIssue(input as Parameters<typeof expiryIssue>[0]) ?? undefined,
            when: () => true,
        });

    const form = spaForm(schema, {
        onSubmit: async ({ name, scope, neverExpires, expiresOn }, { fieldErrors }) => {
            let expiresIn: number | undefined;
            if (!neverExpires && expiresOn) {
                const endOfDay = new Date(expiresOn);
                endOfDay.setHours(23, 59, 59, 999);
                expiresIn = Math.round((endOfDay.getTime() - Date.now()) / 1000);
            }
            try {
                // Not `authClient.apiKey.create`: better-auth refuses scopes from a browser.
                const resp = await createApiKey({ body: { name, scope, ...(expiresIn ? { expiresIn } : {}) } });
                if (resp.data) {
                    createdKey = resp.data.data.key;
                    onCreated();
                    return;
                }
                if (fieldErrors((resp.error as { error?: unknown } | undefined)?.error)) return;
                return errorMessage(resp.error) ?? "Failed to create the API key";
            } catch (e) {
                console.error("Create API key error:", e);
                return "Failed to create the API key";
            }
        },
    });
    const { form: values, attach, submitting } = form;

    const levels = $derived(availableScopes.map((scope) => ({ value: scope, ...SCOPE_LABELS[scope] })));
    const level = $derived(SCOPE_LABELS[$values.scope]);
    const grantsWrites = $derived(scopesUpTo($values.scope).some((scope) => SCOPE_LABELS[scope].writes));
</script>

{#if createdKey}
    <div class="flex flex-col gap-4">
        <Clipboard.Root value={createdKey} timeout={2000} class="flex flex-col gap-3">
            <code class="rounded-2xl bg-taupe-800 p-4 font-mono text-sm break-all text-taupe-50 select-all">{createdKey}</code>
            <Clipboard.Trigger
                class="tap flex h-10 items-center justify-center gap-2 rounded-2xl bg-taupe-700 px-4 text-sm font-medium text-taupe-50 outline-none hover:bg-taupe-600 focus-visible:ring-2 focus-visible:ring-taupe-400/70"
            >
                <Clipboard.Indicator class="flex items-center gap-2">
                    {#snippet copied()}<SolarCheck class="size-4.5 {TONE_TEXT.green}" />Copied{/snippet}
                    <SolarCopy class="size-4.5" />Copy key
                </Clipboard.Indicator>
            </Clipboard.Trigger>
        </Clipboard.Root>
        <p class="flex items-start gap-2.5 rounded-2xl px-3.5 py-2.5 text-sm {TONE.amber}">
            <SolarDangerTriangle class="size-5 shrink-0" />
            You won't see this key again. If you lose it, revoke it and create a new one.
        </p>
        <Button variant="ghost" onclick={onClose}>Done</Button>
    </div>
{:else}
    <form {@attach attach} method="POST" class="flex flex-col gap-5">
        <Field {form} name="name" label="Name" help="So you can recognise it later.">
            {#snippet children(props)}
                <Input {...props} bind:value={$values.name} placeholder="CWL roster bot" maxlength={64} autocomplete="off" disabled={$submitting} />
            {/snippet}
        </Field>

        <div class="flex flex-col gap-2">
            <LevelSlider
                {levels}
                bind:value={() => $values.scope, (scope) => ($values.scope = scope as JpaPermission)}
                label="Access"
                disabled={$submitting}
            >
                {#snippet trailing(scope)}
                    {#if !SCOPE_LABELS[scope as JpaPermission].writes}<span class="text-xs font-normal text-taupe-400">Read only</span>{/if}
                {/snippet}
            </LevelSlider>
            <p class="text-xs text-taupe-400">{level.description}</p>
            {#if grantsWrites}
                <p transition:slide={{ duration: 160 }} class="flex items-start gap-2 text-xs {TONE_TEXT.amber}">
                    <SolarDangerTriangle class="size-4 shrink-0" />
                    It can change data, and includes every level below it. Treat it like a password.
                </p>
            {/if}
        </div>

        <Field {form} name="neverExpires" label="Never expires" help="Turn off to pick a last day." inline>
            {#snippet children(props)}
                <Toggle {...props} bind:checked={$values.neverExpires} disabled={$submitting} />
            {/snippet}
        </Field>
        {#if !$values.neverExpires}
            <Field {form} name="expiresOn" label="Expires on" help="Works until the end of that day. 364 days at most.">
                {#snippet children(props)}
                    <Input {...props} type="date" bind:value={$values.expiresOn} min={minDate} max={maxDate} disabled={$submitting} />
                {/snippet}
            </Field>
        {/if}

        <FormError {form} />
        <div class="flex gap-2">
            <SubmitButton {form} icon={SolarAdd} class="flex-1">Create key</SubmitButton>
            <Button variant="ghost" disabled={$submitting} onclick={onClose}>Cancel</Button>
        </div>
    </form>
{/if}
