<script lang="ts">
    import { authClient } from "#lib/auth.js";
    import ApiKeyCard from "#lib/components/ApiKeyCard.svelte";
    import ApiKeyCreateSidebar from "#lib/components/ApiKeyCreateSidebar.svelte";
    import ApiKeyStatsSidebar from "#lib/components/ApiKeyStatsSidebar.svelte";
    import SidePanel from "#lib/components/shell/SidePanel.svelte";
    import Button from "#lib/components/ui/Button.svelte";
    import CardSkeleton from "#lib/components/ui/CardSkeleton.svelte";
    import EmptyState from "#lib/components/ui/EmptyState.svelte";
    import PageHeader from "#lib/components/ui/PageHeader.svelte";
    import Seo from "#lib/components/ui/Seo.svelte";
    import { maskedKey, SELECTABLE_SCOPES, type ApiKeyRow } from "#lib/config/apiKeys.js";
    import { toast } from "#lib/toast.js";
    import { formatRelativeTime } from "#lib/utils.js";
    import { PUBLIC_SERVER_URL } from "$app/env/public";
    import SolarAdd from "~icons/solar/add-linear";
    import SolarBook2 from "~icons/solar/book-2-bold-duotone";
    import SolarKey from "~icons/solar/key-bold-duotone";
    import type { PageProps } from "./$types";

    let { data }: PageProps = $props();

    const MAX_KEYS = 5;
    // The generated client types only the 200 body, but returns whatever the server sent — a refusal arrives as a value, not a throw.
    let keys = $state<ApiKeyRow[] | null>(null);
    let createdKey = $state<string | null>(null);
    let selectedKey = $state<ApiKeyRow | null>(null);
    let statsPanel = $state<SidePanel | null>(null);
    let createPanel = $state<SidePanel | null>(null);

    const availableScopes = $derived(SELECTABLE_SCOPES.filter((perm) => data.permissions[perm]));
    const atKeyLimit = $derived((keys?.length ?? 0) >= MAX_KEYS);

    const summary = $derived.by(() => {
        if (!keys?.length) return "";
        const active = keys.filter((key) => key.enabled && !(key.expiresAt && new Date(key.expiresAt).getTime() < Date.now())).length;
        const requests = keys.reduce((sum, key) => sum + (key.requestCount ?? 0), 0);
        const lastUsed = Math.max(0, ...keys.map((key) => (key.lastRequest ? new Date(key.lastRequest).getTime() : 0)));
        return [
            `${keys.length} of ${MAX_KEYS} keys`,
            `${active} active`,
            `${requests.toLocaleString()} request${requests === 1 ? "" : "s"} in total`,
            lastUsed ? `last used ${formatRelativeTime(new Date(lastUsed))}` : "never used",
            "each key can make 600 requests an hour",
        ].join(" · ");
    });

    async function loadKeys() {
        const { data: list, error } = await authClient.apiKey.list();
        if (error) toast.error("Failed to load API keys", { description: error.message });
        keys = (list?.apiKeys ?? keys ?? []) as unknown as ApiKeyRow[];
    }

    void loadKeys();

    async function revoke(keyId: string) {
        const name = keys?.find((key) => key.id === keyId)?.name ?? "Unnamed key";
        const { error } = await authClient.apiKey.delete({ keyId });
        if (error) {
            toast.error(`Couldn't revoke ${name}`, { description: error.message });
            return false;
        }
        toast.success(`${name} revoked`, { description: "Anything using this key has stopped working" });
        if (selectedKey?.id === keyId) statsPanel?.close();
        await loadKeys();
    }

    function openStats(apiKey: ApiKeyRow) {
        selectedKey = apiKey;
        statsPanel?.open(apiKey.id);
    }
</script>

<Seo title="API Keys" />

<div class="flex min-h-full flex-col gap-4">
    <PageHeader inline title="API keys" subtitle="Let scripts and bots call the API. A key can never do more than your own account.">
        {#snippet actions()}
            <Button variant="ghost" href={PUBLIC_SERVER_URL} target="_blank" rel="noopener"><SolarBook2 class="size-5" />API docs</Button>
            {#if keys === null}
                <div class="h-10 w-28 skeleton rounded-2xl"></div>
            {:else if keys.length > 0}
                <Button
                    variant="success"
                    disabled={atKeyLimit}
                    tooltip={atKeyLimit ? "Revoke a key before creating another" : ""}
                    tooltipPlacement="bottom"
                    aria-label="New key"
                    onclick={() => createPanel?.open("create")}
                >
                    <SolarAdd class="size-5" />New key
                </Button>
            {/if}
        {/snippet}
    </PageHeader>

    {#if keys === null}
        <div class="flex h-4 items-center" aria-hidden="true"><div class="h-3 w-96 max-w-full skeleton"></div></div>
        <div class="card-grid" aria-busy="true">
            {#each { length: 3 }, i (i)}<CardSkeleton variant="apiKey" />{/each}
        </div>
    {:else if keys.length === 0}
        <EmptyState icon={SolarKey} title="No API keys yet" text="Create one for a script, a bot, or anything else that can't sign in with Discord.">
            <Button variant="success" onclick={() => createPanel?.open("create")}><SolarAdd class="size-5" />Create a key</Button>
        </EmptyState>
    {:else}
        <p class="text-xs text-taupe-400">{summary}</p>
        <div class="card-grid">
            {#each keys as apiKey, i (apiKey.id)}
                <div class="stagger-card" style="--i:{i}">
                    <ApiKeyCard {apiKey} onRevoke={revoke} onViewStats={openStats} />
                </div>
            {/each}
        </div>
        <p class="text-xs text-taupe-500">Send the key in an <code class="text-taupe-300">x-api-key</code> header.</p>
    {/if}
</div>

<SidePanel
    bind:this={createPanel}
    title={createdKey ? "Copy your key" : "New API key"}
    description={createdKey ? "Store it somewhere safe before you close this." : "Give it only the access it needs."}
    onClose={() => (createdKey = null)}
>
    <ApiKeyCreateSidebar {availableScopes} bind:createdKey onCreated={loadKeys} onClose={() => createPanel?.close()} />
</SidePanel>

<SidePanel bind:this={statsPanel} title={selectedKey?.name ?? "Unnamed key"} description={selectedKey ? maskedKey(selectedKey) : undefined}>
    {#if selectedKey}
        <ApiKeyStatsSidebar apiKey={selectedKey} />
    {/if}
</SidePanel>
