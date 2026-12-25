<script lang="ts">
    import Field from "#lib/components/form/Field.svelte";
    import FormError from "#lib/components/form/FormError.svelte";
    import { spaForm } from "#lib/components/form/spaForm.js";
    import SubmitButton from "#lib/components/form/SubmitButton.svelte";
    import Button from "#lib/components/ui/Button.svelte";
    import Input from "#lib/components/ui/Input.svelte";
    import { untrack } from "svelte";
    import { z } from "zod";
    import SolarAdd from "~icons/solar/add-linear";

    let { onSubmit, onCancel }: { onSubmit: (tag: string) => Promise<string | void>; onCancel: () => void } = $props();

    const schema = z.object({
        tag: z
            .string()
            .trim()
            .toUpperCase()
            .transform((tag) => (tag && !tag.startsWith("#") ? `#${tag}` : tag))
            .pipe(z.string().regex(/^#[0289PYLQGRJCUV]{3,12}$/, "Enter a valid clan tag, like #2PP0JCCL"))
            .default(""),
    });

    const form = spaForm(schema, { onSubmit: ({ tag }) => untrack(() => onSubmit)(tag) });
    const { form: values, attach, submitting } = form;
</script>

<form {@attach attach} method="POST" class="flex flex-col gap-5">
    <Field {form} name="tag" label="Clan tag" help="The name, league and leader are fetched from Clash of Clans.">
        {#snippet children(props)}
            <Input {...props} placeholder="#2PP0JCCL" autocomplete="off" bind:value={$values.tag} disabled={$submitting} />
        {/snippet}
    </Field>
    <FormError {form} />
    <div class="flex gap-2">
        <SubmitButton {form} icon={SolarAdd} class="flex-1">Add clan</SubmitButton>
        <Button variant="ghost" disabled={$submitting} onclick={onCancel}>Cancel</Button>
    </div>
</form>
