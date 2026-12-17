<script lang="ts">
    import { authClient, signInWithDiscord } from "#lib/auth.js";
    import Button from "#lib/components/ui/Button.svelte";
    import CardSkeleton from "#lib/components/ui/CardSkeleton.svelte";
    import ConfirmationDialog from "#lib/components/ui/ConfirmationDialog.svelte";
    import Spinner from "#lib/components/ui/Spinner.svelte";
    import { toast } from "#lib/toast.js";
    import { cn } from "#lib/utils.js";
    import { isExpired, type SessionRow } from "#lib/utils/sessions.js";
    import { goto } from "$app/navigation";
    import { untrack, type Component, type Snippet } from "svelte";
    import TablerChevronDown from "~icons/tabler/chevron-down";
    import TablerDevices from "~icons/tabler/devices";
    import TablerDevicesOff from "~icons/tabler/devices-off";
    import TablerLock from "~icons/tabler/lock";
    import TablerRefresh from "~icons/tabler/refresh";
    import TablerShieldX from "~icons/tabler/shield-x";
    import SessionCard from "./SessionCard.svelte";

    type ApiError = { code?: string; message?: string } | null;

    interface Props {
        load: () => Promise<{ sessions: SessionRow[] | null; error: ApiError }>;
        revoke: (session: SessionRow) => Promise<{ error: ApiError }>;
        revokeAll: () => Promise<{ error: ApiError }>;
        revokeAllLabel: string;
        revokeAllDescription: string;
        compact?: boolean;
        heading?: Snippet;
    }

    let { load, revoke, revokeAll, revokeAllLabel, revokeAllDescription, compact = false, heading }: Props = $props();

    const current = authClient.useSession();
    const currentId = $derived($current.data?.session?.id);

    const listClass = $derived(compact ? "space-y-2" : "grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3");

    let sessions = $state.raw<SessionRow[] | null>(null);
    let error = $state.raw<ApiError>(null);
    let showExpired = $state(false);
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
            if (error) toast.error("Failed to log out", { description: error.message });
            else await goto("/");
            return;
        }
        const { error } = await revoke(session).catch(() => ({ error: {} as ApiError }));
        if (error) {
            toast.error("Failed to revoke session", { description: error.message });
            return;
        }
        toast.success("Session revoked");
        sessions = sessions?.filter((s) => s.id !== session.id) ?? null;
    }

    async function handleRevokeAll() {
        revokingAll = true;
        const { error } = await revokeAll().catch(() => ({ error: {} as ApiError }));
        if (error) toast.error("Failed to revoke sessions", { description: error.message });
        else {
            toast.success("Sessions revoked");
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
        <ConfirmationDialog title="{revokeAllLabel}?" description={revokeAllDescription} confirmText={revokeAllLabel} onConfirm={handleRevokeAll}>
            <Button variant="danger" size="sm" class="gap-2" disabled={revokingAll}>
                {#if revokingAll}<Spinner class="size-5" />{:else}<TablerShieldX class="size-5" />{/if}
                {revokeAllLabel}
            </Button>
        </ConfirmationDialog>
    {/if}
{/snippet}

{#snippet message(Icon: Component, title: string, text?: string, action?: Snippet)}
    {#if compact}
        <div class="flex flex-col items-center justify-center gap-3 rounded-lg bg-stone-800 px-4 py-8 text-center text-stone-400">
            <div class="flex items-center gap-2">
                <Icon class="size-6" />
                <span>{title}</span>
            </div>
            {@render action?.()}
        </div>
    {:else}
        <div
            class="stagger-card flex flex-col items-center justify-center gap-4 rounded-lg border-2 border-dashed border-stone-700/50 bg-stone-900/50 px-6 py-10 text-center"
        >
            <div class="rounded-full bg-stone-800 p-3">
                <Icon class="size-7 text-stone-400" />
            </div>
            <div class="flex flex-col gap-1">
                <span class="text-lg font-semibold text-stone-50">{title}</span>
                {#if text}
                    <span class="max-w-md text-sm text-stone-400">{text}</span>
                {/if}
            </div>
            {@render action?.()}
        </div>
    {/if}
{/snippet}

{#snippet signInAgain()}
    <Button onclick={signInWithDiscord}>Sign in again</Button>
{/snippet}

{#snippet retry()}
    <Button class="gap-2" onclick={refresh}>
        <TablerRefresh class="size-5" />
        Try again
    </Button>
{/snippet}

<div class={compact ? "flex flex-col gap-2" : "flex flex-col gap-6"}>
    {#if compact}
        {#if sessions && active.length > 0}
            <div class="flex items-center justify-between gap-2">
                <div class="flex items-center gap-1 text-xs font-medium text-stone-400">
                    <TablerDevices class="size-4" />
                    <span>{active.length} Active</span>
                </div>
                {@render revokeAllButton()}
            </div>
        {/if}
    {:else}
        <div class="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
            {@render heading?.()}
            <div class="flex shrink-0 items-center gap-2">
                {#if sessions}
                    {@render revokeAllButton()}
                {/if}
            </div>
        </div>
    {/if}

    {#if error?.code === "SESSION_NOT_FRESH"}
        {@render message(
            TablerLock,
            "Sign in again to continue",
            "You signed in more than a day ago, so managing sessions needs a fresh login.",
            signInAgain,
        )}
    {:else if error}
        {@render message(TablerDevicesOff, "Failed to load sessions", undefined, retry)}
    {:else if !sessions}
        <div class={listClass} aria-busy="true">
            {#each { length: compact ? 2 : 3 }, i (i)}
                {#if compact}
                    <div class="rounded-lg bg-stone-800 px-3 py-2">
                        <div class="flex items-start justify-between gap-2">
                            <div class="flex min-w-28 flex-1 items-center gap-2">
                                <div class="size-10 shrink-0 skeleton rounded-lg"></div>
                                <div class="flex min-w-0 flex-1 flex-col gap-1">
                                    <div class="h-3.5 w-full max-w-24 skeleton"></div>
                                    <div class="h-3 w-2/3 max-w-16 skeleton"></div>
                                </div>
                            </div>
                            <div class="size-8 shrink-0 skeleton rounded-lg"></div>
                        </div>
                        <div class="mt-2 flex flex-col gap-1 border-t border-stone-700/50 pt-2">
                            {#each { length: 3 }, j (j)}
                                <div class="flex h-4 items-center justify-between">
                                    <div class="h-3 w-20 skeleton"></div>
                                    <div class="h-3 w-12 skeleton"></div>
                                </div>
                            {/each}
                        </div>
                    </div>
                {:else}
                    <CardSkeleton variant="session" />
                {/if}
            {/each}
        </div>
    {:else}
        {#if active.length > 0}
            {@render cards(active)}
        {:else}
            {@render message(TablerDevicesOff, "No active sessions")}
        {/if}

        {#if expired.length > 0}
            <button
                type="button"
                class="flex cursor-pointer items-center gap-1 self-start py-1 text-xs font-medium text-stone-400 transition-colors duration-200 hover:text-stone-200"
                aria-expanded={showExpired}
                onclick={() => (showExpired = !showExpired)}
            >
                <TablerChevronDown class={cn("size-4 transition-transform duration-200", !showExpired && "-rotate-90")} />
                {expired.length} Expired
            </button>
            {#if showExpired}
                {@render cards(expired)}
            {/if}
        {/if}
    {/if}
</div>
