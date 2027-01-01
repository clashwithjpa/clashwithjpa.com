<script lang="ts">
    import Button from "#lib/components/ui/Button.svelte";
    import { TONE } from "#lib/components/ui/tones.js";
    import { cn, errorMessage } from "#lib/utils.js";
    import { getDiscordServers } from "@repo/clashofclans-client";
    import GuildForm from "./GuildForm.svelte";
    import type { DiscordServer, SaveSettings, Settings } from "./settings.js";

    let { settings, save }: { settings: Settings | null; save: SaveSettings } = $props();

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
</script>

<section aria-label="Discord server" class="min-w-0 rounded-3xl bg-taupe-900">
    {#if serversError}
        <div class={cn("flex items-center justify-between gap-3 rounded-3xl p-5 text-sm", TONE.red)} role="alert">
            {serversError}
            <Button size="sm" onclick={loadServers}>Try again</Button>
        </div>
    {:else if settings && servers}
        <GuildForm guildId={settings.guildId} {servers} {save} />
    {:else}
        <div class="flex h-24 items-center gap-4 px-5">
            <div class="size-14 skeleton rounded-2xl"></div>
            <div class="flex flex-col gap-2">
                <div class="h-3 w-24 skeleton"></div>
                <div class="h-4 w-36 skeleton"></div>
                <div class="h-3 w-48 max-w-full skeleton"></div>
            </div>
        </div>
    {/if}
</section>
