<script lang="ts">
    import AccountType from "#lib/components/AccountType.svelte";
    import Avatar from "#lib/components/ui/Avatar.svelte";
    import Badge from "#lib/components/ui/Badge.svelte";
    import Button from "#lib/components/ui/Button.svelte";
    import ConfirmationDialog from "#lib/components/ui/ConfirmationDialog.svelte";
    import EmptyState from "#lib/components/ui/EmptyState.svelte";
    import Panel from "#lib/components/ui/Panel.svelte";
    import Seo from "#lib/components/ui/Seo.svelte";
    import Spinner from "#lib/components/ui/Spinner.svelte";
    import Tooltip from "#lib/components/ui/Tooltip.svelte";
    import TownHall from "#lib/components/ui/TownHall.svelte";
    import { jobs } from "#lib/jobs.svelte.js";
    import { toast } from "#lib/toast.js";
    import { errorMessage, formatDate, formatDateTime } from "#lib/utils.js";
    import { listNames, lookupName } from "#lib/utils/names.js";
    import {
        getJpaClans,
        getJpaCwlClans,
        getUserAccounts,
        getUserApplications,
        getUserCwlApplications,
        importUserAccounts,
        withdrawCwl,
        type GetJPAClansResponse,
        type GetJPACwlClansResponse,
        type GetUserAccountsResponse,
        type GetUserApplicationsResponse,
        type GetUserCwlApplicationsResponse,
    } from "@repo/clashofclans-client";
    import { onMount, type Component } from "svelte";
    import SolarAdd from "~icons/solar/add-linear";
    import SolarCupStar from "~icons/solar/cup-star-bold-duotone";
    import SolarDocumentAdd from "~icons/solar/document-add-bold-duotone";
    import SolarDownloadMinimalistic from "~icons/solar/download-minimalistic-bold-duotone";
    import SolarRefresh from "~icons/solar/refresh-linear";
    import SolarSquareArrowRightUp from "~icons/solar/square-arrow-right-up-linear";
    import type { PageProps } from "./$types";
    import AccountCard from "./AccountCard.svelte";
    import AccountCardSkeleton from "./AccountCardSkeleton.svelte";

    let { data }: PageProps = $props();

    type Cwl = GetUserCwlApplicationsResponse["data"] & {
        clans: GetJPAClansResponse["data"]["clans"];
        cwlClans: GetJPACwlClansResponse["data"]["clans"];
    };
    type NextStep = { icon: Component; title: string; text: string; action?: { label: string; href: string }; canImport?: boolean };

    const verified = $derived(data.permissions.cwl);

    let accounts = $state<GetUserAccountsResponse["data"]["accounts"] | null>(null);
    let accountsFailed = $state(false);
    let cwl = $state.raw<Cwl | null>(null);
    let cwlFailed = $state(false);
    let nothingToImport = $state(false);
    let clanApplications = $state.raw<GetUserApplicationsResponse["data"]["applications"] | null>(null);
    let withdrawing = $state.raw<Cwl["applications"][number]>();
    let confirmWithdraw = $state(false);
    const importing = $derived(jobs.running("dashboard:import"));

    const applications = $derived(cwl?.applications.filter((application) => application.seasonId === cwl?.currentSeasonId) ?? []);
    const cwlOpen = $derived(data.features.cwlEnabled && cwl?.currentSeasonId != null);
    const notSignedUp = $derived.by(() => {
        const signedUp = new Set(applications.map((application) => application.cocAccountTag));
        return (accounts ?? []).filter((account) => !signedUp.has(account.cocAccountTag)).length;
    });
    const showCwl = $derived(verified && (data.features.cwlEnabled || applications.length > 0));
    const inReview = $derived(clanApplications?.some((application) => application.status === "pending") ?? false);
    const settled = $derived(clanApplications !== null && (!verified || ((accounts !== null || accountsFailed) && (cwl !== null || cwlFailed))));

    const nextStep = $derived.by((): NextStep | null => {
        if (!settled) return null;
        const apply = data.features.applicationsEnabled ? { label: "Apply", href: "/dashboard/apply" } : undefined;
        if (!verified && inReview) {
            return {
                icon: SolarDocumentAdd,
                title: "Your application is in review",
                text: "Staff will get to it soon. Been in JPA before? You can import your old accounts right away.",
                canImport: true,
            };
        }
        if (!verified) {
            return {
                icon: SolarDocumentAdd,
                title: "Join a JPA clan",
                text: apply
                    ? "Apply with your Clash account and staff will review it. Been here before? Import your old accounts instead."
                    : "Applications are closed right now. If you were in JPA before, you can still import your old accounts.",
                action: apply,
                canImport: true,
            };
        }
        if (accounts?.length === 0) {
            return {
                icon: SolarDocumentAdd,
                title: "Link your first account",
                text: "If you were in JPA before, we can find your accounts by your Discord ID. Otherwise apply with a new one.",
                action: apply,
                canImport: true,
            };
        }
        if (cwlOpen && notSignedUp > 0) {
            return {
                icon: SolarCupStar,
                title: "CWL sign-ups are open",
                text: applications.length
                    ? `${notSignedUp} of your ${accounts!.length} accounts ${notSignedUp === 1 ? "isn't" : "aren't"} signed up yet.`
                    : "Sign up to get your account assigned to a clan this season.",
                action: { label: "Sign up", href: "/dashboard/cwl" },
            };
        }
        return null;
    });

    async function loadAccounts() {
        accountsFailed = false;
        try {
            accounts = (await getUserAccounts({ throwOnError: true })).data.data.accounts;
        } catch (e) {
            console.error("Failed to load accounts:", e);
            accountsFailed = true;
        }
    }

    async function loadCwl() {
        cwlFailed = false;
        try {
            const [own, clans, cwlClans] = await Promise.all([
                getUserCwlApplications({ throwOnError: true }),
                getJpaClans({ throwOnError: true }),
                getJpaCwlClans({ throwOnError: true }),
            ]);
            cwl = { ...own.data.data, clans: clans.data.data.clans, cwlClans: cwlClans.data.data.clans };
        } catch (e) {
            console.error("Failed to load CWL applications:", e);
            cwlFailed = true;
        }
    }

    async function loadApplications() {
        const resp = await getUserApplications({}).catch(() => null);
        clanApplications = resp?.data?.data.applications ?? [];
    }

    async function withdraw() {
        const application = withdrawing;
        if (!application) return;
        try {
            const resp = await withdrawCwl({ path: { id: application.id } });
            if (resp.data) {
                if (cwl) cwl = { ...cwl, applications: cwl.applications.filter((other) => other.id !== application.id) };
                toast.success(`${application.cocAccountName} is out of CWL`);
                return;
            }
            toast.error(`Couldn't withdraw ${application.cocAccountName} from CWL`, { description: errorMessage(resp.error) });
            void loadCwl();
        } catch (e) {
            toast.error(`Couldn't withdraw ${application.cocAccountName} from CWL`, { description: errorMessage(e) });
        }
        return false;
    }

    const IMPORTED_KEY = "imported-accounts";
    type Imported = { title: string; description: string };

    jobs.onResult<Imported | "nothing" | undefined>("dashboard:import", (outcome) => {
        if (outcome === "nothing") nothingToImport = true;
        else if (outcome) {
            // An import can verify the user, which changes their role. The reload would wipe a notice shown now.
            sessionStorage.setItem(IMPORTED_KEY, JSON.stringify(outcome));
            location.reload();
        }
    });

    function importAccounts() {
        jobs.start("dashboard:import", "Importing accounts", async () => {
            try {
                const resp = await importUserAccounts({});
                if (!resp.data) {
                    toast.error("Failed to import accounts", { description: errorMessage(resp.error) });
                    return;
                }
                const { imported, available } = resp.data.data;
                if (available === 0) {
                    toast.info("No old accounts found for your Discord ID", { description: "Apply with your account instead." });
                    return "nothing";
                }
                if (imported.length === 0) {
                    toast.info("All your accounts are already linked");
                    return "nothing";
                }
                const names = await Promise.all(imported.slice(0, 3).map((account) => lookupName(account.cocAccountTag)));
                return {
                    title: `Imported ${imported.length} account${imported.length === 1 ? "" : "s"}`,
                    description: listNames(names, imported.length),
                };
            } catch (e) {
                console.error("Import error:", e);
                toast.error("Failed to import accounts", { description: errorMessage(e) });
            }
        });
    }

    onMount(() => {
        const imported = sessionStorage.getItem(IMPORTED_KEY);
        if (imported) {
            sessionStorage.removeItem(IMPORTED_KEY);
            const { title, description } = JSON.parse(imported) as Imported;
            toast.success(title, { description });
        }
        void loadApplications();
        if (!verified) return;
        void loadAccounts();
        void loadCwl();
    });
</script>

<Seo title="Dashboard" />

{#snippet failed(what: string, retry: () => void)}
    <div class="flex flex-wrap items-center justify-between gap-3 text-sm text-taupe-400" role="alert">
        Couldn't load {what}.
        <Button size="sm" onclick={retry}><SolarRefresh class="size-4" />Try again</Button>
    </div>
{/snippet}

{#snippet rowSkeleton()}
    <div class="flex min-h-14 items-center gap-3" aria-hidden="true">
        <div class="size-11 shrink-0 skeleton rounded-xl"></div>
        <div class="flex min-w-0 flex-1 flex-col">
            <div class="flex h-6 items-center"><div class="h-4 w-32 skeleton"></div></div>
            <div class="flex h-4 items-center"><div class="h-3 w-44 max-w-full skeleton"></div></div>
        </div>
    </div>
{/snippet}

<div class="@container flex flex-col gap-6">
    <header class="flex items-center gap-4" data-avatar-host>
        <Avatar src={data.user.image} role={data.user.role as never} size="lg" />
        <div class="flex min-w-0 flex-col items-start gap-0.5">
            <h1 class="max-w-full truncate text-2xl font-semibold tracking-tight">Hi, {data.user.name.split(" ")[0]}</h1>
            <Tooltip title={formatDateTime(data.user.createdAt)} placement="bottom">
                <span class="text-sm text-taupe-400">Joined {formatDate(data.user.createdAt)}</span>
            </Tooltip>
        </div>
    </header>

    {#if !settled}
        <div class="flex min-h-22 items-center gap-4 rounded-3xl bg-taupe-900 p-5" aria-hidden="true">
            <div class="size-11 shrink-0 skeleton rounded-2xl"></div>
            <div class="flex flex-1 flex-col gap-2">
                <div class="h-4 w-40 skeleton"></div>
                <div class="h-3 w-3/5 skeleton"></div>
            </div>
        </div>
    {:else if nextStep}
        {const NextIcon = $derived(nextStep.icon)}
        {const showImport = $derived(!!nextStep.canImport && !nothingToImport)}
        <section class="stagger-card flex flex-col gap-4 rounded-3xl bg-taupe-900 p-5 @2xl:flex-row @2xl:items-center">
            <div class="flex min-w-0 flex-1 items-center gap-4">
                <div class="grid size-11 shrink-0 place-items-center rounded-2xl bg-taupe-800 text-taupe-200"><NextIcon class="size-6" /></div>
                <div class="min-w-0">
                    <h2 class="font-semibold text-taupe-50">{nextStep.title}</h2>
                    <p class="text-sm text-taupe-400">{nextStep.text}</p>
                </div>
            </div>
            <div class="flex shrink-0 gap-2 *:flex-1 @2xl:*:flex-none">
                {#if showImport}
                    <Button variant={nextStep.action || inReview ? "base" : "primary"} disabled={importing} onclick={importAccounts}>
                        {#if importing}<Spinner class="size-4.5" />{:else}<SolarDownloadMinimalistic class="size-4.5" />{/if}
                        Import accounts
                    </Button>
                {/if}
                {#if nextStep.action}
                    <Button variant="success" href={nextStep.action.href}>{nextStep.action.label}</Button>
                {/if}
            </div>
        </section>
    {/if}

    {#if clanApplications?.length}
        <Panel title="Your applications">
            <div class="flex flex-col gap-2">
                {#each clanApplications as application (application.id)}
                    {const pending = $derived(application.status === "pending")}
                    <div class="flex min-h-14 items-center gap-3">
                        {#if application.townHall}<TownHall level={application.townHall} class="size-11" />{/if}
                        <div class="min-w-0 flex-1">
                            <h3 class="truncate font-medium text-taupe-50">{application.name ?? application.cocAccountTag}</h3>
                            <p class="text-xs text-taupe-400">
                                <span class="font-mono">{application.cocAccountTag}</span> · Sent {formatDate(application.createdAt)}
                            </p>
                            {#if !pending}<p class="text-xs text-taupe-400">Ask staff on Discord if you want to try again.</p>{/if}
                        </div>
                        <Badge variant={pending ? "amber" : "red"} content={pending ? "In review" : "Rejected"} />
                    </div>
                {/each}
            </div>
        </Panel>
    {/if}

    {#if verified}
        <div class="grid grid-cols-1 items-start gap-4 {showCwl ? '@4xl:grid-cols-2' : ''}">
            <Panel title="Your accounts" subtitle={accounts?.length ? `${accounts.length} linked` : null}>
                {#snippet actions()}
                    {#if data.features.applicationsEnabled && accounts?.length}
                        <Button variant="ghost" size="sm" href="/dashboard/apply"><SolarAdd class="size-4" />Add account</Button>
                    {/if}
                {/snippet}
                {#if accountsFailed}
                    {@render failed("your accounts", loadAccounts)}
                {:else if accounts?.length === 0}
                    <EmptyState compact icon={SolarDocumentAdd} title="No accounts linked yet" />
                {:else}
                    <div class="grid grid-cols-[repeat(auto-fit,minmax(min(100%,21rem),1fr))] gap-3" aria-busy={accounts === null}>
                        {#each accounts as account (account.id)}
                            <AccountCard {account} onExternal={() => (account.isExternal = true)} />
                        {:else}
                            {#each { length: 2 }, i (i)}
                                <div class="@container rounded-2xl bg-taupe-800 p-4">
                                    <div class="flex flex-wrap items-center gap-4"><AccountCardSkeleton /></div>
                                </div>
                            {/each}
                        {/each}
                    </div>
                {/if}
            </Panel>

            {#if showCwl}
                <Panel title="CWL" subtitle={applications[0]?.seasonName}>
                    {#snippet actions()}
                        {#if cwlOpen && applications.length > 0 && notSignedUp > 0}
                            <Button variant="ghost" size="sm" href="/dashboard/cwl"><SolarAdd class="size-4" />Sign up</Button>
                        {/if}
                    {/snippet}
                    <div class="flex flex-col gap-2" aria-busy={!cwl && !cwlFailed}>
                        {#if cwlFailed}
                            {@render failed("your CWL sign-ups", loadCwl)}
                        {:else if !cwl}
                            {#each { length: 3 }, i (i)}{@render rowSkeleton()}{/each}
                        {:else}
                            {#each applications as application (application.id)}
                                {const homeClan = $derived(application.cocAccountClan && cwl.clans[application.cocAccountClan]?.clanName)}
                                <div class="flex min-h-14 items-center gap-3">
                                    <div class="min-w-0 flex-1">
                                        <div class="flex items-center gap-2">
                                            <h3 class="truncate font-medium text-taupe-50">{application.cocAccountName}</h3>
                                            {#if application.isExternal}<AccountType external />{/if}
                                        </div>
                                        <p class="text-xs text-taupe-400">
                                            <span class="font-mono">{application.cocAccountTag}</span>{homeClan ? ` · ${homeClan}` : ""}
                                        </p>
                                        <p class="text-xs text-taupe-400">
                                            Preference {application.preferenceNum} · {application.cocAccountWeight.toLocaleString()} weight ·
                                            <Tooltip title={formatDateTime(application.appliedAt)} placement="top">
                                                <span>{formatDate(application.appliedAt)}</span>
                                            </Tooltip>
                                        </p>
                                    </div>
                                    {#if application.assignedTo}
                                        <Button
                                            variant="success"
                                            size="sm"
                                            class="max-w-40 shrink"
                                            target="_blank"
                                            href="https://link.clashofclans.com/en/?action=OpenClanProfile&tag={encodeURIComponent(
                                                application.assignedTo,
                                            )}"
                                        >
                                            <span class="truncate">{cwl.cwlClans[application.assignedTo]?.clanName ?? "View clan"}</span>
                                            <SolarSquareArrowRightUp class="size-4 shrink-0" />
                                        </Button>
                                    {:else}
                                        <span class="shrink-0 text-xs text-taupe-500">No clan yet</span>
                                        {#if cwlOpen}
                                            <Button
                                                variant="ghost-danger"
                                                size="sm"
                                                aria-label="Withdraw {application.cocAccountName} from CWL"
                                                onclick={() => {
                                                    withdrawing = application;
                                                    confirmWithdraw = true;
                                                }}
                                            >
                                                Withdraw
                                            </Button>
                                        {/if}
                                    {/if}
                                </div>
                            {:else}
                                <EmptyState
                                    compact
                                    icon={SolarCupStar}
                                    tone={cwlOpen ? "amber" : "ghost"}
                                    title={cwl.currentSeasonId == null ? "No CWL right now" : "You're not signed up"}
                                    text={cwlOpen && cwl.currentSeasonId != null
                                        ? "None of your accounts are in this season yet."
                                        : "Sign-ups are closed. Check back when the next season opens."}
                                />
                            {/each}
                        {/if}
                    </div>
                </Panel>
            {/if}
        </div>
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
