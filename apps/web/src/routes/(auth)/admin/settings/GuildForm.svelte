<script lang="ts">
    import Field from "#lib/components/form/Field.svelte";
    import FormError from "#lib/components/form/FormError.svelte";
    import { spaForm } from "#lib/components/form/spaForm.js";
    import SubmitButton from "#lib/components/form/SubmitButton.svelte";
    import Button from "#lib/components/ui/Button.svelte";
    import { TONE_TEXT } from "#lib/components/ui/tones.js";
    import { toast } from "#lib/toast.js";
    import { untrack } from "svelte";
    import { slide } from "svelte/transition";
    import { z } from "zod";
    import ServerPicker from "./ServerPicker.svelte";
    import type { DiscordServer, SaveSettings } from "./settings.js";

    let { guildId, servers, save }: { guildId: string | null; servers: DiscordServer[]; save: SaveSettings } = $props();

    const nameOf = (id: string | null) => servers.find((s) => s.id === id)?.name;

    const form = spaForm(z.object({ guildId: z.string().default("") }), {
        initial: { guildId: untrack(() => guildId) ?? "" },
        guard: true,
        onSubmit: async (values) => {
            const switched = !!guildId;
            const failure = await save({ guildId: values.guildId || null });
            if (failure) return failure;
            toast.success(`Now using ${nameOf(values.guildId) ?? "the new server"}`, {
                description: switched ? "Pick the clan roles and channels again" : undefined,
            });
        },
    });
    const { form: values, attach, submitting } = form;
    const changed = $derived($values.guildId !== (guildId ?? ""));
</script>

<form {@attach attach} method="POST" class="flex flex-col">
    <Field
        {form}
        name="guildId"
        label="Discord server"
        class="[&_label]:sr-only"
        help={servers.length ? undefined : "Add the bot to your server in Discord, then reload this page."}
    >
        {#snippet children(props)}
            <ServerPicker {...props} bind:value={$values.guildId} {servers} disabled={$submitting} />
        {/snippet}
    </Field>
    {#if changed}
        <div class="flex flex-col gap-3 px-5 pt-3 pb-5" transition:slide={{ duration: 200 }}>
            <div class="flex flex-col gap-3 sm:flex-row sm:items-center">
                {#if guildId}
                    <p class="min-w-0 flex-1 text-xs {TONE_TEXT.amber}">
                        Clan roles and channels are from {nameOf(guildId) ?? "the old server"}. You'll need to pick them again, and the CWL reminder
                        channel too.
                    </p>
                {/if}
                <div class="ml-auto flex shrink-0 gap-2">
                    <Button variant="ghost" disabled={$submitting} onclick={() => ($values.guildId = guildId ?? "")}>Cancel</Button>
                    <SubmitButton {form}>Save</SubmitButton>
                </div>
            </div>
            <FormError {form} />
        </div>
    {/if}
</form>
