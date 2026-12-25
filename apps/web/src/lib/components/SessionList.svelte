<script lang="ts">
    import { authClient, signInWithDiscord } from "#lib/auth.js";
    import Button from "#lib/components/ui/Button.svelte";
    import CardSkeleton from "#lib/components/ui/CardSkeleton.svelte";
    import ConfirmationDialog from "#lib/components/ui/ConfirmationDialog.svelte";
    import Spinner from "#lib/components/ui/Spinner.svelte";
    import { toast } from "#lib/toast.js";
    import { cn } from "#lib/utils.js";
    import { details } from "#lib/utils/names.js";
    import { describeClient, isExpired, type SessionRow } from "#lib/utils/sessions.js";
    import { goto } from "$app/navigation";
    import { Collapsible } from "@ark-ui/svelte/collapsible";
    import { untrack, type Component, type Snippet } from "svelte";
    import SolarAltArrowDown from "~icons/solar/alt-arrow-down-linear";
    import SolarLockKeyhole from "~icons/solar/lock-keyhole-bold-duotone";
    import SolarMonitorOff from "~icons/solar/monitor-off-bold-duotone";
    import SolarRefresh from "~icons/solar/refresh-linear";
    import SolarShieldX from "~icons/solar/shield-x-bold-duotone";
    import SessionCard from "./SessionCard.svelte";

    type ApiError = { code?: string; message?: string } | null;

    interface Props {
        load: () => Promise<{ sessions: SessionRow[] | null; error: ApiError }>;
        revoke: (session: SessionRow) => Promise<{ error: ApiError }>;
        revokeAll: () => Promise<{ error: ApiError }>;
        revokeAllLabel: string;
        revokeAllDescription: string;
        compact?: boolean;
        owner?: string;
        heading?: Snippet<[actions: Snippet]>;
    }

    let { load, revoke, revokeAll, revokeAllLabel, revokeAllDescription, compact = false, owner, heading }: Props = $props();

    const current = authClient.useSession();
    const currentId = $derived($current.data?.session?.id);

    const listClass = $derived(compact ? "flex flex-col gap-2" : "card-grid gap-3 [--card-min:22rem]");

    let sessions = $state.raw<SessionRow[] | null>(null);
    let error = $state.raw<ApiError>(null);
    let revokingAll = $state(false);

    const time = (value: string | Date) => new Date(value).getTime();
    const sorted = $derived(
        (sessions ?? []).toSorted((a, b) => Number(b.id === currentId) - Number(a.id === currentId) || time(b.updatedAt) - time(a.updatedAt)),
    );
    const active = $derived(sorted.filter((s) => !isExpired(s)));
    const expired = $derived(sorted.filter(isExpired));
    const canRevokeAll = $derived(active.some((s) => s.id !== currentId));

    let request = 0;
    async function refresh() {
        const id = ++request;
        error = null;
        const result = await load().catch(() => ({ sessions: null, error: {} }));
        if (id !== request) return;
        sessions = result.sessions;
        error = result.sessions ? null : (result.error ?? {});
    }

    $effect(() => {
        if (currentId) untrack(refresh);
    });

    async function handleRevoke(session: SessionRow) {
        if (session.id === currentId) {
            const { error } = await authClient.signOut();
            if (error) toast.error("Couldn't log you out", { description: error.message });
            else await goto("/");
            return;
        }
        const client = describeClient(session.userAgent);
        const device = `${client.browser} on ${client.os}`;
        const { error } = await revoke(session).catch(() => ({ error: {} as ApiError }));
        if (error) {
            toast.error(`Couldn't sign out ${device}`, { description: error.message });
            return;
        }
        toast.success(`${device} is signed out`, { description: details(owner, session.location) });
        sessions = sessions?.filter((s) => s.id !== session.id) ?? null;
    }

    async function handleRevokeAll() {
        revokingAll = true;
        const count = active.filter((s) => s.id !== currentId).length;
        const devices = `${count} ${owner ? "" : "other "}device${count === 1 ? "" : "s"}`;
        const { error } = await revokeAll().catch(() => ({ error: {} as ApiError }));
        if (error) toast.error(`Couldn't sign out ${devices}`, { description: error.message });
        else {
            toast.success(`Signed out ${devices}`, { description: owner ?? "This device stays signed in" });
            await refresh();
        }
        revokingAll = false;
    }
</script>

{#snippet cards(rows: SessionRow[])}
    <div class={listClass}>
        {#each rows as session, i (session.id)}
            <div class="stagger-card" style="--i:{i}">
                <SessionCard {session} {compact} isCurrent={session.id === currentId} onRevoke={handleRevoke} />
            </div>
        {/each}
    </div>
{/snippet}

{#snippet revokeAllButton()}
    {#if canRevokeAll}
        <ConfirmationDialog
            title="{revokeAllLabel}?"
            description={revokeAllDescription}
            confirmText={revokeAllLabel}
            tone="danger"
            onConfirm={handleRevokeAll}
        >
            <Button variant="danger" size={compact ? "sm" : "base"} disabled={revokingAll}>
                {#if revokingAll}<Spinner class="size-4.5" />{:else}<SolarShieldX class="size-4.5" />{/if}
                {revokeAllLabel}
            </Button>
        </ConfirmationDialog>
    {/if}
{/snippet}

{#snippet message(Icon: Component, title: string, text?: string, action?: Snippet)}
    <div class={cn("flex flex-col items-center gap-4 text-center", compact ? "py-8" : "py-16")} role={error ? "alert" : undefined}>
        <Icon class={cn("text-taupe-500", compact ? "size-9" : "size-12")} />
        <div>
            <p class="font-semibold text-taupe-100">{title}</p>
            {#if text}<p class="max-w-sm text-sm text-taupe-400">{text}</p>{/if}
        </div>
        {@render action?.()}
    </div>
{/snippet}

{#snippet signInAgain()}
    <Button onclick={signInWithDiscord}>Sign in again</Button>
{/snippet}

{#snippet retry()}
    <Button onclick={refresh}><SolarRefresh class="size-4.5" />Try again</Button>
{/snippet}

<div class="flex flex-col {compact ? 'gap-3' : 'gap-4'}">
    {#if heading}
        {@render heading(revokeAllButton)}
    {:else if active.length > 0}
        <div class="flex min-h-8 items-center justify-between gap-2">
            <span class="text-xs text-taupe-400">{active.length} active</span>
            {@render revokeAllButton()}
        </div>
    {/if}

    {#if error?.code === "SESSION_NOT_FRESH"}
        {@render message(
            SolarLockKeyhole,
            "Sign in again to continue",
            "You signed in more than a day ago, so managing sessions needs a fresh login.",
            signInAgain,
        )}
    {:else if error}
        {@render message(SolarMonitorOff, "Failed to load sessions", undefined, retry)}
    {:else if !sessions}
        <div class={listClass} aria-busy="true">
            {#each { length: compact ? 2 : 3 }, i (i)}<CardSkeleton variant={compact ? "sessionCompact" : "session"} />{/each}
        </div>
    {:else}
        {#if active.length > 0}
            {@render cards(active)}
        {:else}
            {@render message(SolarMonitorOff, "No active sessions")}
        {/if}

        {#if expired.length > 0}
            <Collapsible.Root class="flex flex-col gap-2" lazyMount unmountOnExit>
                <Collapsible.Trigger
                    class="tap group flex items-center gap-1 self-start rounded-xl py-1.5 pr-3 pl-1.5 text-xs font-medium text-taupe-400 outline-none hover:bg-taupe-800 hover:text-taupe-100 focus-visible:ring-2 focus-visible:ring-taupe-400/70"
                >
                    <SolarAltArrowDown class="size-4 -rotate-90 transition-transform duration-200 group-data-[state=open]:rotate-0" />
                    {expired.length} expired
                </Collapsible.Trigger>
                <Collapsible.Content class="collapse-panel">{@render cards(expired)}</Collapsible.Content>
            </Collapsible.Root>
        {/if}
    {/if}
</div>
