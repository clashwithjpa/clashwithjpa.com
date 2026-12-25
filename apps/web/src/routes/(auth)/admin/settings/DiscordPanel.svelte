<script lang="ts">
    import Button from "#lib/components/ui/Button.svelte";
    import Panel from "#lib/components/ui/Panel.svelte";
    import Spinner from "#lib/components/ui/Spinner.svelte";
    import { TONE } from "#lib/components/ui/tones.js";
    import { jobs } from "#lib/jobs.svelte.js";
    import { toast } from "#lib/toast.js";
    import { cn, errorMessage } from "#lib/utils.js";
    import { getDiscordServers, refreshDiscordUsernames } from "@repo/clashofclans-client";
    import SolarRefresh from "~icons/solar/refresh-linear";
    import SolarUsers from "~icons/solar/users-group-rounded-bold-duotone";
    import GuildForm from "./GuildForm.svelte";
    import SettingRow from "./SettingRow.svelte";
    import type { DiscordServer, SaveSettings, Settings } from "./settings.js";

    let { settings, save, isSuperadmin }: { settings: Settings | null; save: SaveSettings; isSuperadmin: boolean } = $props();

    let servers = $state.raw<DiscordServer[] | null>(null);
    let serversError = $state<string | null>(null);

    async function loadServers() {
        serversError = null;
        try {
            const resp = await getDiscordServers({});
            if (resp.data) servers = resp.data.data.servers;
            else serversError = errorMessage(resp.error) ?? "Couldn't load the bot's servers";
        } catch (e) {
            serversError = errorMessage(e) ?? "Couldn't load the bot's servers";
        }
    }
    loadServers();

    const refreshing = $derived(jobs.running("discord:usernames"));

    function refreshUsernames() {
        jobs.start("discord:usernames", "Refreshing usernames", async () => {
            try {
                const resp = await refreshDiscordUsernames({});
                if (resp.data) toast.success(`Updated ${resp.data.data.updated} of ${resp.data.data.matched} server members`);
                else toast.error("Failed to refresh usernames", { description: errorMessage(resp.error) });
            } catch (e) {
                toast.error("Failed to refresh usernames", { description: errorMessage(e) });
            }
        });
    }
</script>

<Panel title="Discord" subtitle="The server that roles, channels and names come from.">
    <div class="flex flex-col gap-5">
        {#if serversError}
            <div class={cn("flex items-center justify-between gap-3 rounded-2xl py-1.5 pr-1.5 pl-3.5 text-sm", TONE.red)} role="alert">
                {serversError}
                <Button size="sm" onclick={loadServers}>Try again</Button>
            </div>
        {:else if settings && servers}
            <GuildForm guildId={settings.guildId} {servers} {save} />
        {:else}
            <div class="flex flex-col gap-1.5">
                <div class="flex h-5 items-center"><div class="h-3.5 w-12 skeleton"></div></div>
                <div class="flex h-18 items-center gap-3 rounded-2xl bg-taupe-800 px-3">
                    <div class="size-12 skeleton rounded-2xl"></div>
                    <div class="flex flex-col gap-2">
                        <div class="h-3.5 w-36 skeleton"></div>
                        <div class="h-3 w-48 max-w-full skeleton"></div>
                    </div>
                </div>
            </div>
        {/if}
        {#if isSuperadmin}
            <SettingRow icon={SolarUsers} title="Usernames" description="Update everyone's name from the member list.">
                <Button onclick={refreshUsernames} disabled={refreshing}>
                    {#if refreshing}<Spinner class="size-4.5" />{:else}<SolarRefresh class="size-4.5" />{/if}Refresh
                </Button>
            </SettingRow>
        {/if}
    </div>
</Panel>
