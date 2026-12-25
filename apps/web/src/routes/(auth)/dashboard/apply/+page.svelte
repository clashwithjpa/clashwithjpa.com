<script lang="ts">
    import applyArt from "#lib/assets/apply-bg.avif?w=640;960;1440&format=avif&enhanced";
    import Field from "#lib/components/form/Field.svelte";
    import FormError from "#lib/components/form/FormError.svelte";
    import { spaForm } from "#lib/components/form/spaForm.js";
    import SubmitButton from "#lib/components/form/SubmitButton.svelte";
    import GameStat from "#lib/components/GameStat.svelte";
    import HeroTiles from "#lib/components/HeroTiles.svelte";
    import Pass from "#lib/components/Pass.svelte";
    import Badge from "#lib/components/ui/Badge.svelte";
    import Button from "#lib/components/ui/Button.svelte";
    import Input from "#lib/components/ui/Input.svelte";
    import PageHeader from "#lib/components/ui/PageHeader.svelte";
    import Seo from "#lib/components/ui/Seo.svelte";
    import Spinner from "#lib/components/ui/Spinner.svelte";
    import Tabs from "#lib/components/ui/Tabs.svelte";
    import { TONE, TONE_TEXT } from "#lib/components/ui/tones.js";
    import TownHall from "#lib/components/ui/TownHall.svelte";
    import Turnstile from "#lib/components/ui/Turnstile.svelte";
    import { toast } from "#lib/toast.js";
    import { cn, errorMessage } from "#lib/utils.js";
    import { clanLine, cleanTag, homeHeroes, isTag, normalizeTag, type Player } from "#lib/utils/game.js";
    import { LINKS } from "#lib/utils/links.js";
    import { PUBLIC_TURNSTILE_SITE_KEY } from "$app/env/public";
    import { applyUserAccount, getCocPlayer, getUserAccounts, getUserApplications } from "@repo/clashofclans-client";
    import { onMount, type Snippet } from "svelte";
    import { SvelteMap } from "svelte/reactivity";
    import { slide } from "svelte/transition";
    import { z } from "zod";
    import SimpleIconsDiscord from "~icons/simple-icons/discord";
    import SolarCheckCircle from "~icons/solar/check-circle-bold-duotone";
    import SolarCheck from "~icons/solar/check-linear";
    import SolarClipboardText from "~icons/solar/clipboard-text-linear";
    import SolarGlobal from "~icons/solar/global-bold-duotone";
    import SolarSquareArrowRightUp from "~icons/solar/square-arrow-right-up-linear";
    import SolarUsersGroup from "~icons/solar/users-group-rounded-bold-duotone";
    import type { PageProps } from "./$types";

    let { data }: PageProps = $props();

    const NOT_A_TAG = "That isn't a player tag. Tags only use 0 2 8 9 and the letters P Y L Q G R J C U V.";
    const TOKEN_SETTINGS = "https://link.clashofclans.com/en?action=OpenMoreSettings";
    const LOOKUP_DELAY = 400;

    type Known = "linked" | "pending" | "accepted" | "rejected";
    type Lookup = { tag: string; state: "loading" | "found" | "failed"; player?: Player; missing?: boolean };

    const schema = z
        .object({
            cocAccountTag: z
                .string()
                .min(1, { error: "Enter your player tag", abort: true })
                .refine((tag) => isTag(cleanTag(tag)), NOT_A_TAG)
                .default(""),
            apiToken: z.string().trim().min(1, "Paste your API token").max(500).default(""),
            captchaToken: z.string().min(1, "Let the check above finish first").max(2048).default(""),
            isExternal: z.boolean().default(false),
            warWeight: z.number().int().min(1, "Enter a war weight").max(9999999).nullable().default(null),
        })
        .refine((values) => !values.isExternal || values.warWeight !== null, { message: "Enter a war weight", path: ["warWeight"] });

    let turnstile = $state<Turnstile>();
    let lookup = $state.raw<Lookup | null>(null);
    let sent = $state.raw<{ tag: string; name: string; external: boolean } | null>(null);
    const known = new SvelteMap<string, Known>();

    const form = spaForm(schema, {
        onSubmit: async (values, { fieldErrors }) => {
            const { warWeight, isExternal, apiToken } = values;
            const cocAccountTag = cleanTag(values.cocAccountTag);
            try {
                const resp = await applyUserAccount({
                    body: {
                        cocAccountTag,
                        apiToken,
                        captchaToken: values.captchaToken,
                        isExternal,
                        ...(isExternal ? { warWeight: warWeight! } : {}),
                    },
                });
                if (resp.data) {
                    known.set(normalizeTag(cocAccountTag), isExternal ? "linked" : "pending");
                    sent = { tag: cocAccountTag, name: player?.name ?? cocAccountTag, external: isExternal };
                    values.apiToken = "";
                    toast.success(isExternal ? `${sent.name} was added` : `Application sent for ${sent.name}`);
                    return;
                }
                if (fieldErrors((resp.error as { error?: unknown } | undefined)?.error)) return;
                return errorMessage(resp.error) ?? "Couldn't send it. Try again in a minute.";
            } catch (e) {
                return errorMessage(e) ?? "Couldn't send it. Try again in a minute.";
            } finally {
                turnstile?.reset();
                // Superforms writes these back afterwards, which would revive the used token.
                values.captchaToken = "";
            }
        },
    });
    const { form: values, errors, attach, submitting, reset } = form;

    const tag = $derived(cleanTag($values.cocAccountTag));
    const current = $derived(lookup?.tag === tag ? lookup : null);
    const player = $derived(current?.player);
    const heroes = $derived(homeHeroes(player));
    const captchaError = $derived(($errors.captchaToken as string[] | undefined)?.[0]);

    const problem = $derived.by(() => {
        const status = known.get(normalizeTag(tag));
        if (status === "linked") return "This account is already linked to you.";
        if (!status || $values.isExternal) return null;
        if (status === "pending") return "You already applied with this account. Staff will get to it soon.";
        return "There's already an application for this account. Ask staff on Discord if you want to try again.";
    });
    const done = $derived([!!player && !problem && (!$values.isExternal || !!$values.warWeight), !!$values.apiToken.trim(), !!$values.captchaToken]);

    $effect(() => {
        const wanted = tag;
        if (!isTag(wanted)) return;
        let stale = false;
        const timer = setTimeout(async () => {
            lookup = { tag: wanted, state: "loading" };
            const resp = await getCocPlayer({ path: { tag: wanted } }).catch(() => null);
            if (stale) return;
            const found = resp?.data?.data.player;
            lookup = found
                ? { tag: wanted, state: "found", player: found }
                : { tag: wanted, state: "failed", missing: resp?.response?.status === 404 };
        }, LOOKUP_DELAY);
        return () => {
            stale = true;
            clearTimeout(timer);
        };
    });

    onMount(async () => {
        const [applications, accounts] = await Promise.all([
            getUserApplications({}).catch(() => null),
            data.canAddExternal ? getUserAccounts({}).catch(() => null) : null,
        ]);
        for (const { cocAccountTag, status } of applications?.data?.data.applications ?? []) known.set(normalizeTag(cocAccountTag), status);
        for (const { cocAccountTag } of accounts?.data?.data.accounts ?? []) known.set(normalizeTag(cocAccountTag), "linked");
    });

    function setCaptcha(token: string | null) {
        // The captcha solves itself again after a failed send. A normal write would validate and wipe that error.
        values.update((current) => ({ ...current, captchaToken: token ?? "" }), { taint: "ignore" as never });
        if (token) $errors.captchaToken = undefined;
    }

    function setTag(text: string) {
        $values.cocAccountTag = cleanTag(text);
        $errors.cocAccountTag = undefined;
    }

    function setToken(text: string) {
        $values.apiToken = text.trim();
        $errors.apiToken = undefined;
    }

    async function paste(set: (text: string) => void) {
        try {
            const text = await navigator.clipboard.readText();
            if (text.trim()) set(text);
            else toast.info("Your clipboard is empty");
        } catch {
            toast.error("Your browser blocked pasting", { description: "Long-press or right-click the box and paste there." });
        }
    }

    function another() {
        reset();
        sent = null;
    }
</script>

<Seo title="Apply" description="Fill the application to join JPA Clans" />

{#snippet step(index: number, title: string, text: string, content: Snippet)}
    <section class={cn("flex min-w-0 flex-col gap-4 rounded-3xl bg-taupe-900 p-5 @4xl:order-none", index && "order-2")}>
        <header class="flex items-center gap-3">
            <span
                class={cn(
                    "grid size-9 shrink-0 place-items-center rounded-xl text-sm font-semibold transition-colors duration-200",
                    done[index] ? TONE.green : "bg-taupe-800 text-taupe-200",
                )}
            >
                {#if done[index]}<SolarCheck class="size-5" />{:else}{index + 1}{/if}
            </span>
            <div class="min-w-0">
                <h2 class="font-semibold text-taupe-50">{title}</h2>
                <p class="text-xs text-taupe-400">{text}</p>
            </div>
        </header>
        {@render content()}
    </section>
{/snippet}

{#snippet pasteButton(what: string, set: (text: string) => void)}
    <Button variant="ghost" size="sm" class="absolute top-1 right-1" aria-label="Paste {what}" disabled={$submitting} onclick={() => paste(set)}>
        <SolarClipboardText class="size-4" />Paste
    </Button>
{/snippet}

{#snippet account()}
    {#if data.canAddExternal}
        <div class="flex flex-col gap-1.5">
            <Tabs
                label="What the account is for"
                options={[
                    { key: "clan", label: "Join a clan", icon: SolarUsersGroup },
                    { key: "cwl", label: "CWL only", icon: SolarGlobal },
                ]}
                bind:value={
                    () => ($values.isExternal ? "cwl" : "clan"),
                    (kind) => {
                        $values.isExternal = kind === "cwl";
                        if (kind === "clan") $values.warWeight = null;
                    }
                }
            />
            <p class="text-xs text-taupe-400">
                {$values.isExternal ? "An external account. Added right away, and only used for CWL." : "Staff review it and find you a clan."}
            </p>
        </div>
    {/if}

    <Field {form} name="cocAccountTag" label="Player tag" help="It's under your name on your profile in the game. A profile link works too.">
        {#snippet children(props)}
            <div class="relative">
                <Input
                    {...props}
                    bind:value={$values.cocAccountTag}
                    placeholder="#2PP"
                    autocomplete="off"
                    autocapitalize="characters"
                    spellcheck={false}
                    class="pr-24 font-mono"
                    disabled={$submitting}
                    onblur={() => ($values.cocAccountTag = tag)}
                    onpaste={(event) => {
                        event.preventDefault();
                        setTag(event.clipboardData?.getData("text") ?? "");
                    }}
                />
                {@render pasteButton("your tag", setTag)}
            </div>
        {/snippet}
    </Field>

    {#if problem || current}
        <div class="-mt-1 flex min-h-5 items-center gap-2 text-sm" role="status" transition:slide={{ duration: 160 }}>
            {#if problem}
                <p class={TONE_TEXT.amber}>{problem}</p>
            {:else if current?.state === "loading"}
                <Spinner class="size-4 text-taupe-400" /><span class="text-taupe-400">Looking it up…</span>
            {:else if player}
                <SolarCheckCircle class="size-5 shrink-0 {TONE_TEXT.green}" />
                <span class="min-w-0 truncate text-taupe-200">Found {player.name}, Town Hall {player.townHallLevel}</span>
            {:else}
                <p class={current?.missing ? TONE_TEXT.red : TONE_TEXT.amber}>
                    {current?.missing
                        ? "No account has this tag. Check it against your profile."
                        : "The game isn't answering right now. Try again in a minute."}
                </p>
            {/if}
        </div>
    {/if}

    {#if $values.isExternal}
        <div transition:slide={{ duration: 160 }}>
            <Field {form} name="warWeight" label="War weight" help="Not sure? Ask staff on Discord.">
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
        </div>
    {/if}
{/snippet}

{#snippet proof()}
    <ol class="flex flex-col gap-1.5 text-sm text-taupe-300">
        <li>
            1. Open <strong class="font-medium text-taupe-50">Settings</strong>, then
            <strong class="font-medium text-taupe-50">More settings</strong>.
        </li>
        <li>2. Scroll down to <strong class="font-medium text-taupe-50">API token</strong> and tap Show.</li>
        <li>3. Copy it and paste it here.</li>
    </ol>
    <Button href={TOKEN_SETTINGS} target="_blank" rel="noopener" class="w-full @md:w-fit">
        Open settings in the game<SolarSquareArrowRightUp class="size-4 shrink-0" />
    </Button>
    <Field {form} name="apiToken" label="API token" help="Each token works once, so copy a new one if you have to try again.">
        {#snippet children(props)}
            <div class="relative">
                <Input
                    {...props}
                    bind:value={$values.apiToken}
                    placeholder="Paste your token"
                    maxlength={500}
                    autocomplete="off"
                    autocapitalize="off"
                    spellcheck={false}
                    class="pr-24 font-mono"
                    disabled={$submitting}
                />
                {@render pasteButton("your token", setToken)}
            </div>
        {/snippet}
    </Field>
{/snippet}

{#snippet send()}
    <div class="flex flex-col items-center gap-1.5">
        <Turnstile bind:this={turnstile} bind:token={() => $values.captchaToken || null, setCaptcha} siteKey={PUBLIC_TURNSTILE_SITE_KEY} />
        {#if captchaError}
            <p class="text-xs {TONE_TEXT.red}" role="alert">{captchaError}</p>
        {/if}
    </div>
    <FormError {form} />
    <SubmitButton {form} disabled={!!problem}>{$values.isExternal ? "Add account" : "Send application"}</SubmitButton>
{/snippet}

<div class="@container mx-auto flex w-full max-w-5xl flex-col gap-6">
    <PageHeader
        title={sent ? (sent.external ? "Account added" : "Application sent") : "Add your account"}
        subtitle={sent ? undefined : "Three short steps. Have the game open, you'll need it for the second one."}
    />

    <div class="grid grid-cols-1 items-start gap-4 @4xl:grid-cols-[minmax(0,1fr)_22rem]">
        {#if sent}
            <section class="flex animate-in flex-col gap-5 rounded-3xl bg-taupe-900 p-5 fade-in" role="status">
                <div class="flex items-center gap-4">
                    <span class="grid size-12 shrink-0 place-items-center rounded-2xl {TONE.green}"><SolarCheckCircle class="size-7" /></span>
                    <div class="min-w-0">
                        <h2 class="truncate font-semibold text-taupe-50">{sent.name}</h2>
                        <p class="font-mono text-xs text-taupe-400">{sent.tag}</p>
                    </div>
                </div>
                <p class="text-sm text-taupe-300">
                    {#if sent.external}
                        It's linked to you now, so you can sign it up for CWL whenever sign-ups are open.
                    {:else}
                        Staff look at every application by hand. Your dashboard shows it as in review until then. Stay on our Discord so they can
                        reach you.
                    {/if}
                </p>
                <div class="flex flex-wrap gap-2">
                    <Button variant="success" href="/dashboard">Go to dashboard</Button>
                    {#if !sent.external}
                        <Button href={LINKS.discord} target="_blank" rel="noopener"><SimpleIconsDiscord class="size-4" />Open Discord</Button>
                    {/if}
                    <Button variant="ghost" onclick={another}>Add another account</Button>
                </div>
            </section>
        {:else}
            <form {@attach attach} method="POST" class="contents">
                {@render step(0, "Which account?", "We'll show it so you know it's the right one.", account)}
                {@render step(1, "Prove it's yours", "The token can't log in to your game or change anything.", proof)}
                {@render step(2, "Send it", "That's all we need.", send)}
            </form>
        {/if}

        <Pass
            class={cn(
                "order-1 @4xl:sticky @4xl:top-6 @4xl:order-none @4xl:col-start-2 @4xl:row-span-3 @4xl:row-start-1",
                !player && "hidden @4xl:flex",
            )}
        >
            {#snippet art()}
                <enhanced:img src={applyArt} sizes="(max-width: 64rem) 100vw, 22rem" alt="" class="absolute inset-0 size-full object-cover" />
            {/snippet}
            <div class="flex items-end gap-3">
                {#if player}
                    <TownHall level={player.townHallLevel} class="size-24 animate-in zoom-in-90 fade-in" />
                {:else}
                    <div class="grid size-24 shrink-0 place-items-center rounded-3xl bg-taupe-800 text-2xl font-semibold text-taupe-500">TH?</div>
                {/if}
                <div class="min-w-0 pb-1">
                    <h2 class="truncate text-lg font-semibold text-taupe-50">{player?.name ?? "Your account"}</h2>
                    <p class="truncate font-mono text-xs text-taupe-400">{player?.tag ?? (tag || "#")}</p>
                </div>
            </div>
            {#if player}
                <p class="flex min-w-0 items-center gap-2 text-sm text-taupe-300">
                    {#if player.clan}<img src={player.clan.badgeUrls.small} alt="" class="size-6 shrink-0 object-contain" />{/if}
                    <span class="truncate">{clanLine(player)}</span>
                </p>
            {:else}
                <p class="text-sm text-taupe-400">Enter your tag and your account shows up here.</p>
            {/if}
            {const loading = $derived(current?.state === "loading")}
            {#if player || loading}
                <dl class="grid grid-cols-2 gap-3">
                    <GameStat {loading} icon="labels/attacks" value={player?.attackWins.toLocaleString() ?? ""} label="Attacks won" />
                    <GameStat
                        {loading}
                        icon={player?.leagueTier?.iconUrls.small ?? "trophy"}
                        value={player?.trophies.toLocaleString() ?? ""}
                        label="Trophies"
                    />
                    <GameStat {loading} icon="star" value={player?.warStars.toLocaleString() ?? ""} label="War stars" />
                    <GameStat {loading} icon="labels/donations" value={player?.donations.toLocaleString() ?? ""} label="Donated" />
                </dl>
            {/if}
            {#if heroes.length}<HeroTiles {heroes} />{/if}
            {#snippet stub()}
                <div class="flex items-center justify-between gap-3">
                    <span class="text-sm text-taupe-400">{$values.isExternal ? "CWL only" : "Clan application"}</span>
                    {#if sent}
                        <Badge variant={sent.external ? "green" : "amber"} content={sent.external ? "Added" : "In review"} />
                    {:else}
                        <Badge variant="ghost" content="{done.filter(Boolean).length} of 3 done" />
                    {/if}
                </div>
            {/snippet}
        </Pass>
    </div>
</div>
