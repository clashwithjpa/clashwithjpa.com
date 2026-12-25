<script lang="ts">
    import { authClient } from "#lib/auth.js";
    import Field from "#lib/components/form/Field.svelte";
    import FormError from "#lib/components/form/FormError.svelte";
    import { spaForm } from "#lib/components/form/spaForm.js";
    import Dialog from "#lib/components/ui/Dialog.svelte";
    import Input from "#lib/components/ui/Input.svelte";
    import Toggle from "#lib/components/ui/Toggle.svelte";
    import { toast } from "#lib/toast.js";
    import { formatDate } from "#lib/utils.js";
    import { submitForm } from "#lib/utils/submitForm.js";
    import { z } from "zod";

    type Target = { userId: string; name: string };

    let { onBanned }: { onBanned: (userId: string) => unknown } = $props();

    let isOpen = $state(false);
    let target = $state.raw<Target | null>(null);

    export function open(user: Target) {
        target = user;
        form.reset();
        isOpen = true;
    }

    function tomorrow() {
        const now = new Date();
        return new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
    }

    const form = spaForm(
        z
            .object({
                reason: z.string().default(""),
                permanent: z.boolean().default(true),
                until: z.date().nullable().default(null),
            })
            // A half-typed date is also null, so null can't mean a permanent ban.
            .refine(({ permanent, until }) => permanent || (until && until >= tomorrow()), {
                path: ["until"],
                message: "Enter a full date after today",
            }),
        {
            onSubmit: async ({ reason, permanent, until: date }) => {
                if (!target) return;
                const until = permanent ? null : date;
                const { userId, name } = target;
                const { error } = await authClient.admin.banUser({
                    userId,
                    banReason: reason,
                    banExpiresIn: until ? Math.floor((until.getTime() - Date.now()) / 1000) : undefined,
                });
                if (error) return error.message ?? "Failed to ban user";
                isOpen = false;
                toast.success(`${name} has been banned ${until ? `until ${formatDate(until)}` : "permanently"}`, {
                    description: reason || undefined,
                });
                void onBanned(userId);
            },
        },
    );
    const { form: values, attach, submitting } = form;
</script>

<Dialog
    bind:open={isOpen}
    title="Ban {target?.name ?? 'user'}?"
    description="They're signed out right away and can't log in until the ban ends."
    confirmText="Ban"
    tone="danger"
    confirmDisabled={$submitting}
    onConfirm={() => submitForm(form)}
>
    <form {@attach attach} method="POST" class="flex flex-col gap-4">
        <Field {form} name="reason" label="Reason" help="Optional.">
            {#snippet children(props)}
                <Input {...props} autocomplete="off" bind:value={$values.reason} disabled={$submitting} />
            {/snippet}
        </Field>
        <Field {form} name="permanent" label="Permanent" help="Turn this off to pick the day the ban ends." inline>
            {#snippet children(props)}
                <Toggle {...props} bind:checked={$values.permanent} disabled={$submitting} />
            {/snippet}
        </Field>
        {#if !$values.permanent}
            <Field {form} name="until" label="Banned until">
                {#snippet children(props)}
                    <Input {...props} type="date" bind:value={$values.until} min={tomorrow()} disabled={$submitting} />
                {/snippet}
            </Field>
        {/if}
        <FormError {form} />
        <input type="submit" hidden />
    </form>
</Dialog>
