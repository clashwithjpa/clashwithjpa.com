<script lang="ts">
    import Field from "#lib/components/form/Field.svelte";
    import FormError from "#lib/components/form/FormError.svelte";
    import { spaForm } from "#lib/components/form/spaForm.js";
    import SubmitButton from "#lib/components/form/SubmitButton.svelte";
    import Input from "#lib/components/ui/Input.svelte";
    import Seo from "#lib/components/ui/Seo.svelte";
    import Toggle from "#lib/components/ui/Toggle.svelte";
    import { TONE_TEXT } from "#lib/components/ui/tones.js";
    import Turnstile from "#lib/components/ui/Turnstile.svelte";
    import { toast } from "#lib/toast.js";
    import { errorMessage } from "#lib/utils.js";
    import { lookupName } from "#lib/utils/names.js";
    import { PUBLIC_TURNSTILE_SITE_KEY } from "$app/env/public";
    import { applyUserAccount } from "@repo/clashofclans-client";
    import { z } from "zod";
    import SolarAltArrowRight from "~icons/solar/alt-arrow-right-linear";
    import type { PageProps } from "./$types";

    let { data }: PageProps = $props();
    let turnstile = $state<Turnstile>();

    const schema = z
        .object({
            cocAccountTag: z
                .string()
                .trim()
                .min(1, { error: "Account tag is required", abort: true })
                .max(20)
                .regex(/^#/, "Account tag must start with #")
                .default(""),
            apiToken: z.string().trim().min(1, "API token is required").max(500).default(""),
            captchaToken: z.string().min(1, "Complete the captcha first").max(2048).default(""),
            isExternal: z.boolean().default(false),
            warWeight: z.number().int().min(1, "War weight is required").max(9999999).nullable().default(null),
        })
        .refine((values) => !values.isExternal || values.warWeight !== null, {
            message: "War weight is required for external accounts",
            path: ["warWeight"],
        });

    const form = spaForm(schema, {
        resetForm: true,
        onSubmit: async (values, { fieldErrors }) => {
            const { warWeight, isExternal, ...rest } = values;
            try {
                const resp = await applyUserAccount({ body: { ...rest, isExternal, ...(isExternal ? { warWeight: warWeight! } : {}) } });
                if (resp.data) {
                    void lookupName(values.cocAccountTag).then((name) =>
                        toast.success(isExternal ? `${name} added as an external account` : `Application sent for ${name}`, {
                            description: isExternal ? "Only used for CWL" : "Staff will review it soon",
                        }),
                    );
                    return;
                }
                if (fieldErrors((resp.error as { error?: unknown } | undefined)?.error)) return;
                return errorMessage(resp.error) ?? "Failed to submit the application";
            } catch (e) {
                return errorMessage(e) ?? "Failed to submit the application";
            } finally {
                turnstile?.reset();
                // Superforms writes these back afterwards, which would revive the used token.
                values.captchaToken = "";
            }
        },
    });
    const { form: values, errors, attach, submitting } = form;
    const captchaError = $derived(($errors.captchaToken as string[] | undefined)?.[0]);

    function setCaptcha(token: string | null) {
        $values.captchaToken = token ?? "";
        if (token) $errors.captchaToken = undefined;
    }
</script>

<Seo title="Apply" description="Fill the application to join JPA Clans" />

<div class="grid min-h-full grid-cols-1 gap-4 p-4 lg:grid-cols-2 lg:p-3">
    <div class="relative hidden overflow-hidden rounded-3xl lg:block">
        <enhanced:img
            src="#lib/assets/apply-bg.avif?w=1280;1920;2400&format=avif"
            sizes="max(50vw, 174vh)"
            alt=""
            loading="lazy"
            class="absolute inset-0 size-full object-cover"
        />
    </div>
    <div class="mx-auto flex w-full max-w-md flex-col gap-6 lg:justify-center lg:py-8">
        <div>
            <h1 class="text-2xl font-semibold tracking-tight">Clan application</h1>
            <p class="text-sm text-taupe-400">Submit your Clash of Clans account to join JPA clans.</p>
        </div>

        <form {@attach attach} method="POST" class="flex flex-col gap-5">
            <Field {form} name="cocAccountTag" label="Account tag" help="It's under your name in the game. Include the #.">
                {#snippet children(props)}
                    <Input
                        {...props}
                        bind:value={$values.cocAccountTag}
                        placeholder="#EXAMPLE123"
                        maxlength={20}
                        autocomplete="off"
                        autocapitalize="characters"
                        disabled={$submitting}
                    />
                {/snippet}
            </Field>

            <Field {form} name="apiToken" label="API token">
                {#snippet help()}
                    <span class="flex flex-wrap items-center gap-1">
                        In game: Settings
                        <SolarAltArrowRight class="size-3 shrink-0" />
                        More settings
                        <SolarAltArrowRight class="size-3 shrink-0" />
                        API token
                    </span>
                {/snippet}
                {#snippet children(props)}
                    <Input
                        {...props}
                        type="password"
                        bind:value={$values.apiToken}
                        placeholder="Paste your token"
                        maxlength={500}
                        autocomplete="off"
                        disabled={$submitting}
                    />
                {/snippet}
            </Field>

            {#if data.canAddExternal}
                <Field {form} name="isExternal" label="External account" help="Only for CWL. Added right away, without approval." inline>
                    {#snippet children(props)}
                        <Toggle
                            {...props}
                            bind:checked={$values.isExternal}
                            disabled={$submitting}
                            onCheckedChange={(on) => {
                                if (!on) $values.warWeight = null;
                            }}
                        />
                    {/snippet}
                </Field>

                {#if $values.isExternal}
                    <Field {form} name="warWeight" label="War weight">
                        {#snippet children(props)}
                            <Input
                                {...props}
                                type="number"
                                bind:value={$values.warWeight}
                                placeholder="100000"
                                min={1}
                                max={9999999}
                                disabled={$submitting}
                            />
                        {/snippet}
                    </Field>
                {/if}
            {/if}

            <div class="flex flex-col gap-1.5">
                <Turnstile bind:this={turnstile} bind:token={() => $values.captchaToken || null, setCaptcha} siteKey={PUBLIC_TURNSTILE_SITE_KEY} />
                {#if captchaError}
                    <p class="text-xs {TONE_TEXT.red}" role="alert">{captchaError}</p>
                {/if}
            </div>

            <FormError {form} />
            <SubmitButton {form}>{$values.isExternal ? "Add external account" : "Submit application"}</SubmitButton>
        </form>
    </div>
</div>
