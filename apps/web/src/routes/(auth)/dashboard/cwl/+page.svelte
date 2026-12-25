<script lang="ts">
    import cwlArt from "#lib/assets/cwl-bg.avif?w=640;960;1440&format=avif&enhanced";
    import AccountType from "#lib/components/AccountType.svelte";
    import FormError from "#lib/components/form/FormError.svelte";
    import { spaForm } from "#lib/components/form/spaForm.js";
    import SubmitButton from "#lib/components/form/SubmitButton.svelte";
    import Pass from "#lib/components/Pass.svelte";
    import Badge from "#lib/components/ui/Badge.svelte";
    import Button from "#lib/components/ui/Button.svelte";
    import ConfirmationDialog from "#lib/components/ui/ConfirmationDialog.svelte";
    import EmptyState from "#lib/components/ui/EmptyState.svelte";
    import PageHeader from "#lib/components/ui/PageHeader.svelte";
    import Panel from "#lib/components/ui/Panel.svelte";
    import Select, { type Option } from "#lib/components/ui/Select.svelte";
    import Seo from "#lib/components/ui/Seo.svelte";
    import Spinner from "#lib/components/ui/Spinner.svelte";
    import { TONE, TONE_TEXT } from "#lib/components/ui/tones.js";
    import TownHall from "#lib/components/ui/TownHall.svelte";
    import { toast } from "#lib/toast.js";
    import { cn, errorMessage } from "#lib/utils.js";
    import { normalizeTag, type Player } from "#lib/utils/game.js";
    import { listNames } from "#lib/utils/names.js";
    import {
        applyCwl,
        getCocPlayer,
        getJpaClans,
        getJpaCwlClans,
        getUserAccounts,
        getUserCwlApplications,
        withdrawCwl,
        type GetJPACwlClansResponse,
        type GetUserAccountsResponse,
        type GetUserCwlApplicationsResponse,
    } from "@repo/clashofclans-client";
    import { slide } from "svelte/transition";
    import { z } from "zod";
    import SolarCheck from "~icons/solar/check-linear";
    import SolarDangerCircle from "~icons/solar/danger-circle-bold-duotone";
    import SolarDocumentAdd from "~icons/solar/document-add-bold-duotone";
    import SolarHistory from "~icons/solar/history-linear";
    import SolarRefresh from "~icons/solar/refresh-linear";

    type Account = GetUserAccountsResponse["data"]["accounts"][number] & { player?: Player; name: string };
    type Application = GetUserCwlApplicationsResponse["data"]["applications"][number];
    type Issue = { path: (string | number)[]; message: string };

    let accounts = $state.raw<Account[]>([]);
    let applications = $state.raw<Application[]>([]);
    let seasonId = $state<number | null>(null);
    let clans = $state.raw<Option[]>([]);
    let cwlClans = $state.raw<GetJPACwlClansResponse["data"]["clans"]>({});
    let status = $state<"loading" | "ready" | "failed">("loading");
    let sending = $state<string | null>(null);
    let withdrawing = $state.raw<Application>();
    let confirmWithdraw = $state(false);

    const accountFor = (tag: string) => accounts.find((account) => account.cocAccountTag === tag);

    const schema = z
        .object({ picks: z.array(z.object({ tag: z.string(), clan: z.string().max(50) })).default([]) })
        .superRefine(({ picks }, context) => {
            picks.forEach(({ tag, clan }, i) => {
                if (clan || accountFor(tag)?.isExternal) return;
                context.addIssue({ code: "custom", path: ["picks", i, "clan"], message: "Pick the clan this account plays in" });
            });
        });

    const form = spaForm(schema, {
        onSubmit: async (values, { fieldErrors }) => {
            const wanted = values.picks.map((pick) => ({ ...pick, number: numbers.get(pick.tag)! }));
            const added: string[] = [];
            const left: typeof values.picks = [];
            const issues: Issue[] = [];
            let stopped: string | undefined;

            for (const { tag, clan, number } of wanted) {
                const account = accountFor(tag)!;
                let failure = stopped;
                if (!stopped) {
                    sending = tag;
                    const resp = await applyCwl({ body: { tag, preferenceNum: number, accountClan: account.isExternal ? null : clan } }).catch(
                        (error: unknown) => ({ data: undefined, error, response: undefined }),
                    );
                    if (resp.data) {
                        added.push(account.name);
                        continue;
                    }
                    failure = errorMessage(resp.error) ?? "Couldn't sign this account up. Try again.";
                    // Closed sign-ups, a lost connection or a rate limit would fail every other account the same way.
                    if ([0, 401, 403, 429].includes(resp.response?.status ?? 0)) stopped = failure;
                }
                if (!stopped) issues.push({ path: ["picks", left.length, "tag"], message: failure! });
                left.push({ tag, clan });
            }
            sending = null;
            values.picks = left;
            if (added.length) {
                toast.success(`${listNames(added)} ${added.length === 1 ? "is" : "are"} signed up for CWL`);
                await loadApplications().catch(() => (status = "failed"));
            }
            if (stopped) return stopped;
            fieldErrors(issues);
        },
    });
    const { form: values, errors, attach, submitting } = form;

    const picks = $derived($values.picks);
    const issues = $derived($errors.picks as Record<number, { tag?: string[]; clan?: string[] }> | undefined);
    const signedUp = $derived(
        new Map(
            applications.filter((application) => application.seasonId === seasonId).map((application) => [application.cocAccountTag, application]),
        ),
    );
    const available = $derived(accounts.filter((account) => !signedUp.has(account.cocAccountTag)));
    const season = $derived(signedUp.values().next().value?.seasonName);
    const settled = $derived([...signedUp.values()].sort((a, b) => a.preferenceNum - b.preferenceNum));

    const numbers = $derived.by(() => {
        const taken = new Set(settled.map((application) => application.preferenceNum));
        const result = new Map<string, number>();
        let number = 0;
        for (const { tag } of picks) {
            do number++;
            while (taken.has(number));
            result.set(tag, number);
        }
        return result;
    });

    const lineup = $derived(
        [
            ...settled.map((application) => ({ number: application.preferenceNum, name: application.cocAccountName, in: true })),
            ...picks.map(({ tag }) => ({ number: numbers.get(tag)!, name: accountFor(tag)?.name ?? tag, in: false })),
        ].sort((a, b) => a.number - b.number),
    );

    const lastSeason = $derived.by(() => {
        const past = applications.filter((application) => application.seasonId !== seasonId);
        const latest = Math.max(...past.map((application) => application.seasonId));
        return past.filter((application) => application.seasonId === latest).sort((a, b) => a.preferenceNum - b.preferenceNum);
    });
    const again = $derived(
        lastSeason.map((application) => application.cocAccountTag).filter((tag) => available.some((a) => a.cocAccountTag === tag)),
    );

    const isClan = (tag: string | null | undefined): tag is string => clans.some((clan) => clan.value === tag);

    function pick(tag: string) {
        const account = accountFor(tag);
        const before = lastSeason.find((application) => application.cocAccountTag === tag)?.cocAccountClan;
        const clan = account?.isExternal ? "" : [account?.player?.clan?.tag, before].find(isClan);
        return { tag, clan: clan ?? "" };
    }

    function choose(next: typeof picks) {
        $values.picks = next;
        $errors = {};
    }

    const toggle = (tag: string) => choose(numbers.has(tag) ? picks.filter((other) => other.tag !== tag) : [...picks, pick(tag)]);
    const setClan = (tag: string, clan: string) => choose(picks.map((other) => (other.tag === tag ? { tag, clan } : other)));

    async function describe(account: GetUserAccountsResponse["data"]["accounts"][number]): Promise<Account> {
        const resp = await getCocPlayer({ path: { tag: account.cocAccountTag } }).catch(() => null);
        const player = resp?.data?.data.player;
        return { ...account, player, name: player?.name ?? account.cocAccountTag };
    }

    async function loadApplications() {
        const { data } = (await getUserCwlApplications({ throwOnError: true })).data;
        applications = data.applications;
        seasonId = data.currentSeasonId;
    }

    async function load() {
        status = "loading";
        try {
            const [own, jpa, cwl] = await Promise.all([
                getUserAccounts({ throwOnError: true }),
                getJpaClans({ throwOnError: true }),
                getJpaCwlClans({ throwOnError: true }),
                loadApplications(),
            ]);
            clans = Object.values(jpa.data.data.clans).map((clan) => ({
                label: clan.clanName ?? clan.clanTag,
                value: clan.clanTag,
                hint: clan.clanTag,
                icon: clan.clanBadge ?? undefined,
            }));
            cwlClans = cwl.data.data.clans;
            accounts = await Promise.all(own.data.data.accounts.map(describe));
            if (available.length === 1) choose([pick(available[0].cocAccountTag)]);
            status = "ready";
        } catch (e) {
            console.error("Failed to load the CWL form:", e);
            status = "failed";
        }
    }

    async function withdraw() {
        const application = withdrawing;
        if (!application) return;
        const failed = (error: unknown) =>
            toast.error(`Couldn't withdraw ${application.cocAccountName} from CWL`, { description: errorMessage(error) });
        try {
            const resp = await withdrawCwl({ path: { id: application.id } });
            if (resp.data) {
                applications = applications.filter((other) => other.id !== application.id);
                toast.success(`${application.cocAccountName} is out of CWL`);
                return;
            }
            failed(resp.error);
            void loadApplications().catch(console.error);
        } catch (e) {
            failed(e);
        }
        return false;
    }

    void load();
</script>

<Seo title="Clan War League" description="Apply for Clan War League and manage your application." />

{#snippet about(account: Account)}
    <TownHall level={account.player?.townHallLevel} class="size-11" />
    <span class="flex min-w-0 flex-1 flex-col">
        <span class="flex min-w-0 flex-wrap items-center gap-x-2">
            <span class="max-w-full truncate font-medium text-taupe-50">{account.name}</span>
            {#if account.isExternal}<AccountType external />{/if}
        </span>
        <span class="text-xs text-taupe-400">
            <span class="font-mono">{account.cocAccountTag}</span> · {account.warWeight
                ? `${account.warWeight.toLocaleString()} weight`
                : "No weight saved"}
        </span>
    </span>
{/snippet}

<div class="@container mx-auto flex w-full max-w-5xl flex-col gap-6">
    <PageHeader title="Clan War League" subtitle="Pick the accounts you want to play with this season." />

    {#if status === "failed"}
        <EmptyState icon={SolarDangerCircle} tone="red" title="Couldn't load your accounts" text="Check your connection and try again." role="alert">
            <Button onclick={load}><SolarRefresh class="size-4.5" />Try again</Button>
        </EmptyState>
    {:else if status === "ready" && accounts.length === 0}
        <EmptyState icon={SolarDocumentAdd} title="Link an account first" text="You need a linked account before you can sign up for CWL.">
            <Button href="/dashboard">Go to your accounts</Button>
        </EmptyState>
    {:else}
        <form {@attach attach} method="POST" class="grid grid-cols-1 items-start gap-4 @4xl:grid-cols-[minmax(0,1fr)_22rem]">
            <div class="flex min-w-0 flex-col gap-4">
                {#if status === "loading" || available.length}
                    <Panel title="Your accounts">
                        {#snippet actions()}
                            {#if available.length > 1}
                                {const all = $derived(picks.length === available.length)}
                                <Button
                                    variant="ghost"
                                    size="sm"
                                    disabled={$submitting}
                                    onclick={() =>
                                        choose(
                                            all
                                                ? []
                                                : [
                                                      ...picks,
                                                      ...available.filter((a) => !numbers.has(a.cocAccountTag)).map((a) => pick(a.cocAccountTag)),
                                                  ],
                                        )}
                                >
                                    {all ? "Clear" : "Select all"}
                                </Button>
                            {/if}
                        {/snippet}
                        {#if status === "ready"}
                            <div class="-mt-2 mb-3 flex flex-wrap items-center justify-between gap-3">
                                <p class="text-sm text-taupe-400">
                                    {available.length > 1 ? "Tap them in the order you want the CWL bonus." : "Tap to add or remove it."}
                                </p>
                                {#if again.length && !picks.length}
                                    <Button
                                        size="sm"
                                        disabled={$submitting}
                                        tooltip="Same accounts and order as {lastSeason[0].seasonName}"
                                        onclick={() => choose(again.map(pick))}
                                    >
                                        <SolarHistory class="size-4" />Same as last time
                                    </Button>
                                {/if}
                            </div>
                        {/if}
                        <ul class="-mx-2 flex flex-col gap-1" aria-busy={status === "loading"}>
                            {#if status === "loading"}
                                {#each { length: 3 }, i (i)}
                                    <li class="flex h-15 items-center gap-3 px-2" aria-hidden="true">
                                        <div class="size-8 shrink-0 skeleton rounded-xl"></div>
                                        <div class="size-11 shrink-0 skeleton rounded-xl"></div>
                                        <div class="flex flex-1 flex-col gap-2">
                                            <div class="h-3.5 w-32 skeleton"></div>
                                            <div class="h-3 w-44 max-w-full skeleton"></div>
                                        </div>
                                    </li>
                                {/each}
                            {:else}
                                {#each available as account (account.cocAccountTag)}
                                    {const tag = $derived(account.cocAccountTag)}
                                    {const number = $derived(numbers.get(tag))}
                                    {const index = $derived(picks.findIndex((other) => other.tag === tag))}
                                    {const issue = $derived(issues?.[index])}
                                    {const problem = $derived(issue?.clan?.[0] ?? issue?.tag?.[0])}
                                    <li
                                        class={cn("rounded-2xl transition-colors duration-200", number && "bg-taupe-800")}
                                        transition:slide={{ duration: 200 }}
                                    >
                                        <button
                                            type="button"
                                            aria-pressed={!!number}
                                            disabled={$submitting}
                                            class={cn(
                                                "flex min-h-15 w-full cursor-pointer items-center gap-3 rounded-2xl p-2 text-left transition-colors duration-200 outline-none focus-visible:ring-2 focus-visible:ring-taupe-400/70 disabled:cursor-default",
                                                !number && "hover:bg-taupe-800/60",
                                            )}
                                            onclick={() => toggle(tag)}
                                        >
                                            <span
                                                class={cn(
                                                    "grid size-8 shrink-0 place-items-center rounded-xl text-sm font-semibold tabular-nums transition-colors duration-200",
                                                    number ? TONE.green : "bg-taupe-800",
                                                )}
                                            >
                                                {#if sending === tag}<Spinner class="size-4.5" />{:else}{number ?? ""}{/if}
                                            </span>
                                            {@render about(account)}
                                        </button>
                                        {#if number && !account.isExternal}
                                            <div class="flex items-center gap-3 px-2 pb-2 pl-13" transition:slide={{ duration: 200 }}>
                                                <span class="shrink-0 text-sm text-taupe-400">Plays in</span>
                                                <Select
                                                    options={clans}
                                                    value={picks[index]?.clan}
                                                    onValueChange={(clan) => setClan(tag, clan)}
                                                    placeholder="Pick a clan"
                                                    disabled={$submitting}
                                                    aria-label="Clan {account.name} plays in"
                                                    aria-invalid={issue?.clan ? "true" : undefined}
                                                    triggerClass="bg-taupe-700/60 hover:bg-taupe-700"
                                                    class="max-w-72"
                                                />
                                            </div>
                                        {/if}
                                        {#if problem}
                                            <p class="px-2 pb-3 pl-13 text-xs {TONE_TEXT.red}" role="alert" transition:slide={{ duration: 160 }}>
                                                {problem}
                                            </p>
                                        {/if}
                                    </li>
                                {/each}
                            {/if}
                        </ul>
                    </Panel>
                {/if}

                {#if status === "ready" && settled.length}
                    <Panel title="Signed up" subtitle="{settled.length} of {accounts.length} accounts">
                        <ul class="flex flex-col gap-2">
                            {#each settled as application (application.id)}
                                {const account = $derived(accountFor(application.cocAccountTag))}
                                {const clan = $derived(
                                    application.assignedTo && (cwlClans[application.assignedTo]?.clanName ?? application.assignedTo),
                                )}
                                <li class="flex min-h-14 items-center gap-3" transition:slide={{ duration: 200 }}>
                                    {#if account}
                                        {@render about(account)}
                                    {:else}
                                        <span class="min-w-0 flex-1 truncate font-medium text-taupe-50">{application.cocAccountName}</span>
                                    {/if}
                                    {#if clan}
                                        <Badge variant="green" content={clan} class="max-w-36 shrink" />
                                    {:else}
                                        <span class="hidden shrink-0 text-xs text-taupe-500 @md:block">No clan yet</span>
                                        <Button
                                            variant="ghost-danger"
                                            size="sm"
                                            disabled={$submitting}
                                            aria-label="Withdraw {application.cocAccountName} from CWL"
                                            onclick={() => {
                                                withdrawing = application;
                                                confirmWithdraw = true;
                                            }}
                                        >
                                            Withdraw
                                        </Button>
                                    {/if}
                                </li>
                            {/each}
                        </ul>
                    </Panel>
                {/if}
            </div>

            <Pass class="@4xl:sticky @4xl:top-6">
                {#snippet art()}
                    <enhanced:img src={cwlArt} sizes="(max-width: 64rem) 100vw, 22rem" alt="" class="absolute inset-0 size-full object-cover" />
                {/snippet}
                <div>
                    <h2 class="text-lg font-semibold text-taupe-50">{season ?? "Your lineup"}</h2>
                    <p class="text-sm text-taupe-300">Who's first in line for the CWL bonus</p>
                </div>
                {#if lineup.length}
                    <ol class="flex flex-col gap-2">
                        {#each lineup as entry (entry.number)}
                            <li class="flex h-8 min-w-0 items-center gap-3 text-sm">
                                <span class="w-5 shrink-0 text-right text-taupe-500 tabular-nums">{entry.number}</span>
                                <span class={cn("min-w-0 flex-1 truncate", entry.in ? "text-taupe-50" : "text-taupe-300")}>{entry.name}</span>
                                {#if entry.in}<SolarCheck class="size-4.5 shrink-0 {TONE_TEXT.green}" aria-label="Signed up" />{/if}
                            </li>
                        {/each}
                    </ol>
                {:else if status === "ready"}
                    <p class="text-sm text-taupe-400">Nobody yet. Tap an account to add it.</p>
                {/if}
                {#snippet stub()}
                    <div class="flex flex-col gap-3">
                        <FormError {form} />
                        {#if status === "ready" && !available.length}
                            <p class="text-center text-sm text-taupe-300">You're all signed up. Staff will put you in a clan.</p>
                            <Button href="/dashboard">Back to dashboard</Button>
                        {:else}
                            <SubmitButton {form} disabled={!picks.length}>
                                {picks.length > 1 ? `Sign up ${picks.length} accounts` : "Sign up"}
                            </SubmitButton>
                        {/if}
                    </div>
                {/snippet}
            </Pass>
        </form>
    {/if}
</div>

<ConfirmationDialog
    bind:open={confirmWithdraw}
    title="Withdraw from CWL?"
    description="{withdrawing?.cocAccountName ?? 'This account'} comes off this season's list. You can sign up again while sign-ups are open."
    confirmText="Withdraw"
    tone="danger"
    onConfirm={withdraw}
/>
