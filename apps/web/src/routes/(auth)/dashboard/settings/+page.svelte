<script lang="ts">
    import { authClient } from "#lib/auth.js";
    import SessionList from "#lib/components/SessionList.svelte";
    import Seo from "#lib/components/ui/Seo.svelte";

    async function load() {
        const { data, error } = await authClient.listSessions();
        return { sessions: data, error };
    }
</script>

<Seo title="Settings" />

<SessionList
    {load}
    revoke={({ token }) => authClient.revokeSession({ token })}
    revokeAll={() => authClient.revokeOtherSessions()}
    revokeAllLabel="Sign out other devices"
    revokeAllDescription="Every device except this one will be signed out and has to log in again."
>
    {#snippet heading()}
        <div class="flex min-w-0 flex-col gap-1">
            <h1 class="text-4xl font-bold">Active Sessions</h1>
            <p class="text-sm text-stone-400">Manage your active sessions across all devices.</p>
        </div>
    {/snippet}
</SessionList>
