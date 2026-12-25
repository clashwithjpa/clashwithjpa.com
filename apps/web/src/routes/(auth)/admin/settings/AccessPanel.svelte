<script lang="ts">
    import ConfirmationDialog from "#lib/components/ui/ConfirmationDialog.svelte";
    import Panel from "#lib/components/ui/Panel.svelte";
    import Toggle from "#lib/components/ui/Toggle.svelte";
    import { toast } from "#lib/toast.js";
    import type { Component } from "svelte";
    import SolarCupStar from "~icons/solar/cup-star-bold-duotone";
    import SolarDocumentText from "~icons/solar/document-text-bold-duotone";
    import SolarShieldWarning from "~icons/solar/shield-warning-bold-duotone";
    import SettingRow from "./SettingRow.svelte";
    import type { SaveSettings, Settings } from "./settings.js";

    let { settings, save }: { settings: Settings | null; save: SaveSettings } = $props();

    type Key = "applicationsEnabled" | "cwlEnabled" | "siteMaintenanceMode";
    const rows: { key: Key; icon: Component; title: string; description: string }[] = [
        { key: "applicationsEnabled", icon: SolarDocumentText, title: "Clan applications", description: "People can apply to join a clan." },
        { key: "cwlEnabled", icon: SolarCupStar, title: "CWL sign-ups", description: "Members can sign up for Clan War League." },
        { key: "siteMaintenanceMode", icon: SolarShieldWarning, title: "Maintenance mode", description: "Only admins can use the site." },
    ];

    let saving = $state<Partial<Record<Key, boolean>>>({});
    let confirmingMaintenance = $state(false);

    async function set(key: Key, on: boolean) {
        saving[key] = true;
        const failure = await save({ [key]: on });
        saving[key] = false;
        if (failure)
            toast.error(
                `Couldn't turn ${on ? "on" : "off"} ${rows.find((row) => row.key === key)?.title.replace(/^[A-Z](?=[a-z])/, (c) => c.toLowerCase())}`,
                { description: failure },
            );
        return !failure;
    }

    const isOn = (key: Key) => !!settings?.[key] || (key === "siteMaintenanceMode" && confirmingMaintenance);

    function onToggle(key: Key, on: boolean) {
        if (key === "siteMaintenanceMode" && on) confirmingMaintenance = true;
        else void set(key, on);
    }
</script>

<Panel title="Access" subtitle="Changes here save right away.">
    <div class="flex flex-col gap-4">
        {#each rows as { key, icon, title, description } (key)}
            <SettingRow {icon} {title} {description}>
                {#if settings}
                    <Toggle bind:checked={() => isOn(key), (on) => onToggle(key, on)} label={title} disabled={saving[key]} />
                {:else}
                    <div class="h-7 w-12 shrink-0 skeleton rounded-full"></div>
                {/if}
            </SettingRow>
        {/each}
    </div>
</Panel>

<ConfirmationDialog
    bind:open={confirmingMaintenance}
    title="Turn on maintenance mode?"
    description="Everyone except admins is locked out of the site until you turn it off again."
    confirmText="Turn on"
    tone="danger"
    onConfirm={() => set("siteMaintenanceMode", true)}
/>
