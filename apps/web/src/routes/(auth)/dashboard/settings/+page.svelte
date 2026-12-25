<script lang="ts">
    import { authClient } from "#lib/auth.js";
    import SessionList from "#lib/components/SessionList.svelte";
    import PageHeader from "#lib/components/ui/PageHeader.svelte";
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
    {#snippet heading(actions)}
        <PageHeader inline title="Settings" subtitle="Devices signed in to your account." {actions} />
    {/snippet}
</SessionList>
