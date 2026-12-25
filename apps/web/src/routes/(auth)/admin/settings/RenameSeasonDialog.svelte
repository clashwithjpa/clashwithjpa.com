<script lang="ts">
    import Field from "#lib/components/form/Field.svelte";
    import FormError from "#lib/components/form/FormError.svelte";
    import { spaForm } from "#lib/components/form/spaForm.js";
    import Dialog from "#lib/components/ui/Dialog.svelte";
    import Input from "#lib/components/ui/Input.svelte";
    import { toast } from "#lib/toast.js";
    import { errorMessage } from "#lib/utils.js";
    import { submitForm } from "#lib/utils/submitForm.js";
    import { renameCwlSeason } from "@repo/clashofclans-client";
    import { untrack } from "svelte";
    import { z } from "zod";
    import type { Season } from "./settings.js";

    let { season, onRenamed, onClosed }: { season: Season; onRenamed: () => Promise<void>; onClosed: () => void } = $props();

    let open = $state(true);

    const form = spaForm(z.object({ name: z.string().trim().min(1, "Enter a name").default("") }), {
        initial: { name: untrack(() => season.name) },
        onSubmit: async ({ name }, { fieldErrors }) => {
            try {
                const resp = await renameCwlSeason({ path: { id: season.id }, body: { name } });
                if (resp.data) {
                    toast.success(`${season.name} is now called ${name}`);
                    await onRenamed();
                    open = false;
                    return;
                }
                if (fieldErrors((resp.error as { error?: unknown } | undefined)?.error)) return;
                return errorMessage(resp.error) ?? "Failed to rename the season";
            } catch (e) {
                return errorMessage(e) ?? "Failed to rename the season";
            }
        },
    });
    const { form: values, attach, submitting } = form;
</script>

<Dialog bind:open title="Rename season" confirmText="Save" confirmDisabled={$submitting} onConfirm={() => submitForm(form)} onClose={onClosed}>
    <form {@attach attach} method="POST" class="flex flex-col gap-4">
        <Field {form} name="name" label="Name">
            {#snippet children(props)}
                <Input {...props} bind:value={$values.name} autocomplete="off" disabled={$submitting} />
            {/snippet}
        </Field>
        <FormError {form} />
    </form>
</Dialog>
