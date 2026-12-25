<script lang="ts">
    import Field from "#lib/components/form/Field.svelte";
    import FormError from "#lib/components/form/FormError.svelte";
    import { spaForm } from "#lib/components/form/spaForm.js";
    import SubmitButton from "#lib/components/form/SubmitButton.svelte";
    import Button from "#lib/components/ui/Button.svelte";
    import Input from "#lib/components/ui/Input.svelte";
    import type { Option } from "#lib/components/ui/Select.svelte";
    import Select from "#lib/components/ui/Select.svelte";
    import Seo from "#lib/components/ui/Seo.svelte";
    import { townHallUrl } from "#lib/components/ui/TownHall.svelte";
    import { toast } from "#lib/toast.js";
    import { errorMessage } from "#lib/utils.js";
    import {
        applyCwl,
        getCocPlayer,
        getJpaClans,
        getUserAccounts,
        getUserCwlApplications,
        type GetUserAccountsResponse,
    } from "@repo/clashofclans-client";
    import { SvelteMap } from "svelte/reactivity";
    import { z } from "zod";
    import SolarRefresh from "~icons/solar/refresh-linear";

    type AccountOption = Option & { name: string; warWeight: number; clanTag?: string; isExternal: boolean };

    let accounts = $state.raw<AccountOption[]>([]);
    let clans = $state.raw<Option[]>([]);
    let status = $state<"loading" | "ready" | "failed">("loading");

    const signedUp = new SvelteMap<string, number>();
    const available = $derived(accounts.filter((account) => !signedUp.has(account.value)));

    function nextPreference() {
        const taken = new Set(signedUp.values());
        for (let number = 1; number <= accounts.length; number++) if (!taken.has(number)) return number;
        return 1;
    }

    const accountFor = (tag: string) => accounts.find((account) => account.value === tag);

    const schema = z
        .object({
            tag: z.string().min(1, "Pick an account").default(""),
            accountClan: z.string().max(50).default(""),
            preferenceNum: z.number("Enter a number").int().min(1).max(99).nullable().default(1),
        })
        .superRefine((values, context) => {
            if (values.preferenceNum === null) context.addIssue({ code: "custom", path: ["preferenceNum"], message: "Enter a number" });
            else if (values.preferenceNum > accounts.length) {
                context.addIssue({ code: "custom", path: ["preferenceNum"], message: `Pick a number from 1 to ${accounts.length}` });
            }
            if (values.tag && !accountFor(values.tag)?.isExternal && !values.accountClan.trim()) {
                context.addIssue({ code: "custom", path: ["accountClan"], message: "Pick a clan" });
            }
        });

    const form = spaForm(schema, {
        resetForm: true,
        onSubmit: async ({ tag, accountClan, preferenceNum }, { fieldErrors }) => {
            const account = accountFor(tag);
            try {
                const resp = await applyCwl({ body: { tag, preferenceNum: preferenceNum!, accountClan: account?.isExternal ? null : accountClan } });
                if (resp.data) {
                    signedUp.set(tag, preferenceNum!);
                    toast.success(`${account?.name ?? tag} is signed up for CWL`);
                    return;
                }
                if (fieldErrors((resp.error as { error?: unknown } | undefined)?.error)) return;
                return errorMessage(resp.error) ?? "Failed to submit the CWL application";
            } catch (e) {
                return errorMessage(e) ?? "Failed to submit the CWL application";
            }
        },
    });
    const { form: values, attach, submitting } = form;
    const selected = $derived(accountFor($values.tag));

    function pickAccount(tag: string) {
        const account = accountFor(tag);
        $values.preferenceNum = nextPreference();
        if (account?.isExternal) $values.accountClan = "";
        else if (account?.clanTag && clans.some((clan) => clan.value === account.clanTag)) $values.accountClan = account.clanTag;
    }

    async function describeAccount(account: GetUserAccountsResponse["data"]["accounts"][number]): Promise<AccountOption> {
        const { cocAccountTag: tag, warWeight, isExternal } = account;
        const resp = await getCocPlayer({ path: { tag } }).catch(() => null);
        const player = resp?.data?.data.player;
        return {
            value: tag,
            name: player?.name ?? tag,
            label: player?.name ?? tag,
            hint: isExternal ? `${tag} · External` : tag,
            icon: player ? townHallUrl(player.townHallLevel) : undefined,
            clanTag: player?.clan?.tag,
            warWeight,
            isExternal,
        };
    }

    async function load() {
        status = "loading";
        try {
            const [own, jpa, cwl] = await Promise.all([
                getUserAccounts({ throwOnError: true }),
                getJpaClans({ throwOnError: true }),
                getUserCwlApplications({ throwOnError: true }),
            ]);
            signedUp.clear();
            for (const application of cwl.data.data.applications) {
                if (application.seasonId === cwl.data.data.currentSeasonId) signedUp.set(application.cocAccountTag, application.preferenceNum);
            }
            clans = Object.values(jpa.data.data.clans).map((clan) => ({
                label: clan.clanName ?? clan.clanTag,
                value: clan.clanTag,
                hint: clan.clanTag,
                icon: clan.clanBadge ?? undefined,
            }));
            accounts = await Promise.all(own.data.data.accounts.map(describeAccount));
            status = "ready";
        } catch (e) {
            console.error("Failed to load the CWL form:", e);
            status = "failed";
        }
    }

    void load();
</script>

<Seo title="Clan War League" description="Apply for Clan War League and manage your application." />

<div class="grid min-h-full grid-cols-1 gap-4 p-4 lg:grid-cols-2 lg:p-3">
    <div class="mx-auto flex w-full max-w-md flex-col gap-6 lg:justify-center lg:py-8">
        <div>
            <h1 class="text-2xl font-semibold tracking-tight">Clan War League</h1>
            <p class="text-sm text-taupe-400">Sign up one account at a time for this season.</p>
        </div>

        {#if status === "loading"}
            <div class="flex flex-col gap-5" aria-busy="true">
                {#each ["w-16", "w-24", "w-20"] as width, i (i)}
                    <div class="flex flex-col gap-1.5">
                        <div class="flex h-5 items-center"><div class="h-3.5 skeleton {width}"></div></div>
                        <div class="h-10 skeleton rounded-2xl"></div>
                    </div>
                {/each}
                <div class="h-10 skeleton rounded-2xl"></div>
            </div>
        {:else if status === "failed"}
            <div class="flex flex-col items-start gap-3 rounded-3xl bg-taupe-900 p-5" role="alert">
                <p class="text-sm text-taupe-300">Couldn't load your accounts.</p>
                <Button onclick={load}><SolarRefresh class="size-4.5" />Try again</Button>
            </div>
        {:else if accounts.length === 0}
            <div class="flex flex-col items-start gap-3 rounded-3xl bg-taupe-900 p-5">
                <p class="text-sm text-taupe-300">You need a linked account before you can sign up for CWL.</p>
                <Button href="/dashboard">Go to your accounts</Button>
            </div>
        {:else if available.length === 0}
            <div class="flex flex-col items-start gap-3 rounded-3xl bg-taupe-900 p-5">
                <p class="text-sm text-taupe-300">
                    {accounts.length === 1 ? "Your account is" : `All ${accounts.length} of your accounts are`} signed up for this season.
                </p>
                <Button href="/dashboard">See your sign-ups</Button>
            </div>
        {:else}
            <form {@attach attach} method="POST" class="flex flex-col gap-5">
                <Field {form} name="tag" label="Account" help={selected ? `Saved war weight: ${selected.warWeight.toLocaleString()}` : undefined}>
                    {#snippet children(props)}
                        <Select
                            {...props}
                            options={available}
                            bind:value={$values.tag}
                            onValueChange={pickAccount}
                            placeholder="Pick a linked account"
                            disabled={$submitting}
                        />
                    {/snippet}
                </Field>

                {#if !selected?.isExternal}
                    <Field {form} name="accountClan" label="Clan" help="The clan this account plays in.">
                        {#snippet children(props)}
                            <Select {...props} options={clans} bind:value={$values.accountClan} placeholder="Pick a clan" disabled={$submitting} />
                        {/snippet}
                    </Field>
                {/if}

                <Field
                    {form}
                    name="preferenceNum"
                    label="Preference"
                    help="With several accounts, the one with the lowest number comes first for the CWL bonus."
                >
                    {#snippet children(props)}
                        <Input {...props} type="number" bind:value={$values.preferenceNum} min={1} max={accounts.length} disabled={$submitting} />
                    {/snippet}
                </Field>

                <FormError {form} />
                <SubmitButton {form}>Sign up for CWL</SubmitButton>
            </form>
        {/if}
    </div>
    <div class="relative hidden overflow-hidden rounded-3xl lg:block">
        <enhanced:img
            src="#lib/assets/cwl-bg.avif?w=1280;1920;2560;3840&format=avif"
            sizes="max(50vw, 174vh)"
            alt=""
            loading="lazy"
            class="absolute inset-0 size-full object-cover"
        />
    </div>
</div>
