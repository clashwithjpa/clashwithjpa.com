<script lang="ts">
    import Button from "#lib/components/ui/Button.svelte";
    import Panel from "#lib/components/ui/Panel.svelte";
    import Toggle from "#lib/components/ui/Toggle.svelte";
    import { toast } from "#lib/toast.js";
    import { errorMessage } from "#lib/utils.js";
    import { getCwlPingSettings, updateCwlPingSettings } from "@repo/clashofclans-client";
    import { onMount } from "svelte";
    import SolarRefresh from "~icons/solar/refresh-linear";
    import CwlPingControls from "./CwlPingControls.svelte";
    import type { CwlPing } from "./settings.js";

    let { guildId, onChange }: { guildId: string | null; onChange: () => void } = $props();

    let ping = $state<Partial<CwlPing> | null>(null);
    let failed = $state(false);
    let saving = $state(false);

    async function load() {
        failed = false;
        try {
            const resp = await getCwlPingSettings({});
            if (resp.data) ping = resp.data.data.settings ?? {};
            else failed = true;
        } catch {
            failed = true;
        }
    }
    onMount(() => void load());

    async function setEnabled(enabled: boolean) {
        ping = { ...ping, enabled };
        saving = true;
        let failure: string | undefined;
        try {
            const resp = await updateCwlPingSettings({ body: { enabled } });
            if (!resp.data) failure = errorMessage(resp.error) ?? "The server refused the change";
        } catch (e) {
            failure = errorMessage(e) ?? "The server can't be reached";
        }
        saving = false;
        if (!failure) return onChange();
        ping = { ...ping, enabled: !enabled };
        toast.error(`Couldn't turn ${enabled ? "on" : "off"} CWL reminders`, { description: failure });
    }
</script>

<Panel title="CWL reminders" subtitle="Pings people who haven't joined their CWL clan yet.">
    {#snippet actions()}
        {#if ping}
            <Toggle bind:checked={() => ping?.enabled ?? false, (on) => void setEnabled(on)} label="CWL reminders" disabled={saving} />
        {:else if !failed}
            <div class="h-7 w-12 skeleton rounded-full"></div>
        {/if}
    {/snippet}

    {#if ping}
        <CwlPingControls
            {ping}
            {guildId}
            onSaved={(saved) => {
                ping = { ...ping, ...saved };
                onChange();
            }}
            onRan={() => {
                void load();
                onChange();
            }}
        />
    {:else if failed}
        <div class="flex flex-col items-center gap-3 py-6 text-center" role="alert">
            <p class="text-sm text-taupe-400">Couldn't load the reminder settings.</p>
            <Button size="sm" onclick={load}><SolarRefresh class="size-4" />Try again</Button>
        </div>
    {:else}
        <div class="flex flex-col gap-4" aria-busy="true">
            {#each { length: 2 }, i (i)}
                <div class="flex flex-col gap-1.5">
                    <div class="flex h-5 items-center"><div class="h-3.5 w-24 skeleton"></div></div>
                    <div class="h-10 skeleton rounded-2xl"></div>
                    <div class="flex h-4 items-center"><div class="h-3 w-56 max-w-full skeleton"></div></div>
                </div>
            {/each}
            <div class="h-10 skeleton rounded-2xl"></div>
        </div>
    {/if}
</Panel>
