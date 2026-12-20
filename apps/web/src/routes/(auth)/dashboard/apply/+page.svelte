<script lang="ts">
    import Button from "#lib/components/ui/Button.svelte";
    import Input from "#lib/components/ui/Input.svelte";
    import Seo from "#lib/components/ui/Seo.svelte";
    import Spinner from "#lib/components/ui/Spinner.svelte";
    import { toast } from "#lib/toast.js";
    import { errorMessage } from "#lib/utils.js";
    import { PUBLIC_TURNSTILE_SITE_KEY } from "$app/env/public";
    import { Field } from "@ark-ui/svelte/field";
    import { applyUserAccount } from "@repo/clashofclans-client";
    import { Turnstile } from "svelte-turnstile";
    import TablerArrowRight from "~icons/tabler/arrow-right";

    let { data } = $props();

    let cocAccountTag = $state("");
    let apiToken = $state("");
    let captchaToken = $state<string | null>(null);
    let isExternal = $state(false);
    let warWeight = $state<number | "">("");
    let reset = $state<() => void>();
    let isLoading = $state(false);
    let fieldErrors = $state<Record<string, string>>({});

    type ApiError = {
        path: string[];
        message: string;
    };

    const parseErrors = (error: unknown): Record<string, string> => {
        const errors: Record<string, string> = {};

        if (Array.isArray(error)) {
            error.forEach((err: ApiError) => {
                const fieldName = err.path?.[0];
                errors[fieldName] = err.message;
            });
        }

        return errors;
    };

    const handleSubmit = async (e: SubmitEvent) => {
        e.preventDefault();
        fieldErrors = {};

        if (!cocAccountTag.trim()) {
            toast.error("Account tag is required");
            return;
        }

        if (!cocAccountTag.startsWith("#")) {
            toast.error("Account tag must start with #");
            return;
        }

        if (!apiToken.trim()) {
            toast.error("API token is required");
            return;
        }

        if (!captchaToken) {
            toast.error("Please complete the captcha verification");
            return;
        }

        if (isExternal && (warWeight === "" || isNaN(Number(warWeight)) || Number(warWeight) <= 0)) {
            toast.error("War weight is required for external accounts");
            return;
        }

        isLoading = true;
        try {
            const data = await applyUserAccount({
                body: {
                    cocAccountTag,
                    apiToken,
                    captchaToken,
                    isExternal,
                    ...(isExternal ? { warWeight: Number(warWeight) } : {}),
                },
            });

            if (data.data) {
                toast.success(isExternal ? "External account added successfully!" : "Application submitted successfully!");
                cocAccountTag = "";
                apiToken = "";
                isExternal = false;
                warWeight = "";
                fieldErrors = {};
            } else {
                console.log(data);
                const errorData = data.error && "error" in data.error ? data.error.error : undefined;

                if (Array.isArray(errorData)) {
                    fieldErrors = parseErrors(errorData);
                    toast.error("Failed to submit application");
                } else if (typeof errorData === "string") {
                    toast.error(errorData);
                } else {
                    toast.error("Failed to submit application");
                }
            }
        } catch (err) {
            toast.error(errorMessage(err) || "Failed to submit application");
            console.error("Submit error:", err);
        } finally {
            captchaToken = null;
            reset?.();
            isLoading = false;
        }
    };
</script>

<Seo title="Apply" description="Fill the application to join JPA Clans" />

<div class="grid size-full grid-cols-1 gap-4 p-4 md:grid-cols-2">
    <div class="relative hidden h-full overflow-hidden rounded-xl md:block">
        <enhanced:img
            src="#lib/assets/apply-bg.avif?w=1280;1920;2400&format=avif"
            sizes="max(50vw, 174vh)"
            alt=""
            loading="lazy"
            class="absolute inset-0 size-full object-cover"
        />
    </div>
    <div class="flex size-full flex-col justify-center gap-8 lg:p-8">
        <div class="flex flex-col gap-1">
            <h1 class="text-4xl font-bold">Clan Application</h1>
            <p class="text-sm text-stone-400">Submit your Clash of Clans account to join JPA clans</p>
        </div>

        <form onsubmit={handleSubmit} class="flex flex-col gap-6">
            <Field.Root required invalid={!!fieldErrors.cocAccountTag} class="flex flex-col gap-1">
                <Field.Label class="text-sm font-medium">Account Tag</Field.Label>
                <Input
                    bind:value={cocAccountTag}
                    placeholder="#EXAMPLE123"
                    pattern="^#.*"
                    minlength={1}
                    maxlength={20}
                    disabled={isLoading}
                    aria-invalid={!!fieldErrors.cocAccountTag}
                />
                {#if fieldErrors.cocAccountTag}
                    <Field.ErrorText class="text-xs text-red-400">{fieldErrors.cocAccountTag}</Field.ErrorText>
                {:else}
                    <Field.HelperText class="text-xs text-stone-400">Include the # symbol at the beginning</Field.HelperText>
                {/if}
            </Field.Root>

            <Field.Root required invalid={!!fieldErrors.apiToken} class="flex flex-col gap-1">
                <Field.Label class="text-sm font-medium">API Token</Field.Label>
                <Input
                    bind:value={apiToken}
                    type="password"
                    placeholder="Enter your API token"
                    maxlength={500}
                    disabled={isLoading}
                    aria-invalid={!!fieldErrors.apiToken}
                />
                {#if fieldErrors.apiToken}
                    <Field.ErrorText class="text-xs text-red-400">{fieldErrors.apiToken}</Field.ErrorText>
                {:else}
                    <Field.HelperText class="flex flex-wrap items-center gap-1 text-xs text-stone-400">
                        Find it in game under
                        <span class="text-stone-200">Settings</span>
                        <TablerArrowRight class="size-3 shrink-0" />
                        <span class="text-stone-200">More Settings</span>
                        <TablerArrowRight class="size-3 shrink-0" />
                        <span class="text-stone-200">API Token</span>
                    </Field.HelperText>
                {/if}
            </Field.Root>

            {#if data.canAddExternal}
                <label class="flex cursor-pointer items-start gap-2">
                    <Input type="checkbox" bind:checked={isExternal} disabled={isLoading} class="mt-1" />
                    <span class="flex flex-col">
                        <span class="text-sm font-medium">External account (CWL only)</span>
                        <span class="text-xs text-stone-400">An account you only bring for CWL. Added directly without admin approval.</span>
                    </span>
                </label>

                {#if isExternal}
                    <Field.Root required invalid={!!fieldErrors.warWeight} class="flex flex-col gap-1">
                        <Field.Label class="text-sm font-medium">War Weight</Field.Label>
                        <Input
                            bind:value={warWeight}
                            type="number"
                            placeholder="E.g. 100000"
                            min={1}
                            max={9999999}
                            disabled={isLoading}
                            aria-invalid={!!fieldErrors.warWeight}
                        />
                        {#if fieldErrors.warWeight}
                            <Field.ErrorText class="text-xs text-red-400">{fieldErrors.warWeight}</Field.ErrorText>
                        {:else}
                            <Field.HelperText class="text-xs text-stone-400">War weight of your base</Field.HelperText>
                        {/if}
                    </Field.Root>
                {/if}
            {/if}

            <div class="flex justify-center">
                <Turnstile
                    on:callback={(e) => {
                        captchaToken = e.detail.token;
                    }}
                    siteKey={PUBLIC_TURNSTILE_SITE_KEY}
                    class="flex justify-center"
                    bind:reset
                />
            </div>

            <Button
                type="submit"
                disabled={isLoading || !cocAccountTag || !apiToken || !captchaToken || (isExternal && (warWeight === "" || Number(warWeight) <= 0))}
            >
                {#if isLoading}
                    <span class="flex items-center justify-center gap-2">
                        <Spinner class="size-4" /> Submitting...
                    </span>
                {:else}
                    <span> {isExternal ? "Add External Account" : "Submit Application"} </span>
                {/if}
            </Button>
        </form>
    </div>
</div>
