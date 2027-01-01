<script lang="ts">
    import Button from "#lib/components/ui/Button.svelte";
    import PageHeader from "#lib/components/ui/PageHeader.svelte";
    import Seo from "#lib/components/ui/Seo.svelte";
    import { errorMessage } from "#lib/utils.js";
    import { getAdminSettings, getCwlSeasons, updateAdminSettings } from "@repo/clashofclans-client";
    import { onMount } from "svelte";
    import SolarRefresh from "~icons/solar/refresh-linear";
    import type { PageProps } from "./$types";
    import AccessPanel from "./AccessPanel.svelte";
    import CwlPingPanel from "./CwlPingPanel.svelte";
    import DiscordPanel from "./DiscordPanel.svelte";
    import JobsPanel from "./JobsPanel.svelte";
    import SeasonsPanel from "./SeasonsPanel.svelte";
    import type { SaveSettings, Season, Settings } from "./settings.js";

    let { data }: PageProps = $props();

    let settings = $state<Settings | null>(null);
    let failed = $state(false);
    let seasons = $state<Season[] | null>(null);
    let seasonsFailed = $state(false);
    let jobsPanel = $state<JobsPanel>();

    async function loadSettings() {
        failed = false;
        try {
            const resp = await getAdminSettings({});
            if (resp.data?.data.settings) settings = resp.data.data.settings;
            else failed = true;
        } catch {
            failed = true;
        }
    }

    async function loadSeasons() {
        seasonsFailed = false;
        try {
            const resp = await getCwlSeasons({});
            if (resp.data) seasons = resp.data.data.seasons;
            else seasonsFailed = true;
        } catch {
            seasonsFailed = true;
        }
    }

    onMount(() => {
        void loadSettings();
        void loadSeasons();
    });

    // Only what changed, so two admins don't overwrite each other.
    const save: SaveSettings = async (patch) => {
        if (!settings) return "The settings aren't loaded yet";
        const before = Object.fromEntries(Object.keys(patch).map((key) => [key, settings![key as keyof typeof patch]]));
        // The channel list reloads when the server changes, so that has to wait until it's saved.
        if (!("guildId" in patch)) settings = { ...settings, ...patch };
        let failure: string;
        try {
            const resp = await updateAdminSettings({ body: patch });
            if (resp.data) {
                settings = { ...settings, ...patch };
                return;
            }
            failure = errorMessage(resp.error) ?? "The server refused the change";
        } catch (e) {
            failure = errorMessage(e) ?? "The server can't be reached";
        }
        settings = { ...settings, ...before };
        return failure;
    };
</script>

<Seo title="Admin Settings" description="Manage site settings" />

<div class="flex flex-col gap-4">
    <PageHeader title="Site settings" subtitle="They apply to everyone on the site." />

    {#if failed}
        <div class="flex flex-col items-center gap-4 py-16 text-center" role="alert">
            <p class="text-sm text-taupe-400">Couldn't load the settings.</p>
            <Button onclick={loadSettings}><SolarRefresh class="size-4.5" />Try again</Button>
        </div>
    {:else}
        <div class="grid grid-cols-1 items-start gap-4 xl:grid-cols-2">
            <div class="flex min-w-0 flex-col gap-4">
                <AccessPanel {settings} {save} />
                <DiscordPanel {settings} {save} />
                {#if data.isSuperadmin}
                    <CwlPingPanel guildId={settings?.guildId ?? null} onChange={() => void jobsPanel?.load()} />
                {/if}
            </div>
            <SeasonsPanel
                {settings}
                {seasons}
                failed={seasonsFailed}
                {save}
                reloadSeasons={loadSeasons}
                onDeleted={async () => {
                    await Promise.all([loadSeasons(), loadSettings()]);
                }}
            />
        </div>
        <JobsPanel bind:this={jobsPanel} />
    {/if}
</div>
