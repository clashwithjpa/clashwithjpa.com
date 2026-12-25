<script lang="ts">
    import Field from "#lib/components/form/Field.svelte";
    import FormError from "#lib/components/form/FormError.svelte";
    import { spaForm } from "#lib/components/form/spaForm.js";
    import SubmitButton from "#lib/components/form/SubmitButton.svelte";
    import Button from "#lib/components/ui/Button.svelte";
    import Input from "#lib/components/ui/Input.svelte";
    import type { Option } from "#lib/components/ui/Select.svelte";
    import Select from "#lib/components/ui/Select.svelte";
    import Spinner from "#lib/components/ui/Spinner.svelte";
    import { TONE_TEXT } from "#lib/components/ui/tones.js";
    import Tooltip from "#lib/components/ui/Tooltip.svelte";
    import { channelOptions } from "#lib/discord/options.js";
    import { jobs } from "#lib/jobs.svelte.js";
    import { toast } from "#lib/toast.js";
    import { errorMessage, formatDateTime, formatRelativeTime } from "#lib/utils.js";
    import {
        getCwlPingChannels,
        previewCwlPing,
        runCwlPingNow,
        testCwlPing,
        updateCwlPingSettings,
        type PreviewCwlPingResponse,
    } from "@repo/clashofclans-client";
    import { untrack, type Component } from "svelte";
    import { z } from "zod";
    import SolarEye from "~icons/solar/eye-bold-duotone";
    import SolarPlain from "~icons/solar/plain-bold-duotone";
    import SolarPlay from "~icons/solar/play-bold-duotone";
    import SolarSquareArrowRightUp from "~icons/solar/square-arrow-right-up-linear";
    import type { CwlPing } from "./settings.js";

    let {
        ping,
        guildId,
        onSaved,
        onRan,
    }: {
        ping: Partial<CwlPing>;
        guildId: string | null;
        onSaved: (saved: Partial<CwlPing>) => void;
        onRan: () => void;
    } = $props();

    type Preview = PreviewCwlPingResponse["data"];

    let channels = $state<Option[]>([]);
    let channelsGuildId = $state("");
    let channelsError = $state<string | null>(null);
    let preview = $state<Preview | null>(null);

    async function loadChannels() {
        try {
            const resp = await getCwlPingChannels({});
            if (resp.data) {
                channelsGuildId = resp.data.data.guildId;
                channels = channelOptions(resp.data.data.channels);
                channelsError = null;
            } else {
                channelsError = errorMessage(resp.error) ?? "Couldn't load the channels";
            }
        } catch (e) {
            channelsError = errorMessage(e) ?? "Couldn't load the channels";
        }
    }
    $effect(() => {
        void guildId;
        void untrack(loadChannels);
    });

    const form = spaForm(
        z.object({
            channelId: z.string().default(""),
            intervalMinutes: z
                .number()
                .int("Use whole minutes")
                .min(1, "Use 1 to 240 minutes")
                .max(240, "Use 1 to 240 minutes")
                .nullable()
                .refine((minutes) => minutes !== null, "Enter how many minutes to wait")
                .default(5),
        }),
        {
            initial: untrack(() => ({ channelId: ping.channelId ?? "", intervalMinutes: ping.intervalMinutes ?? 5 })),
            guard: true,
            onSubmit: async (values, { fieldErrors }) => {
                const body = { channelId: values.channelId || null, intervalMinutes: values.intervalMinutes! };
                try {
                    const resp = await updateCwlPingSettings({ body });
                    if (resp.data) {
                        onSaved(body);
                        toast.success("Reminder settings saved");
                        return;
                    }
                    if (fieldErrors((resp.error as { error?: unknown } | undefined)?.error)) return;
                    return errorMessage(resp.error) ?? "Failed to save the reminder settings";
                } catch (e) {
                    return errorMessage(e) ?? "Failed to save the reminder settings";
                }
            },
        },
    );
    const { form: values, attach, submitting } = form;

    function testPing() {
        const channelId = $values.channelId || undefined;
        jobs.start("cwl-ping:test", "Sending test ping", async () => {
            try {
                const resp = await testCwlPing({ body: { channelId } });
                if (resp.data) toast.success("Test ping sent", { description: "Check the channel in Discord" });
                else toast.error("Failed to send the test ping", { description: errorMessage(resp.error) });
            } catch (e) {
                toast.error("Failed to send the test ping", { description: errorMessage(e) });
            }
        });
    }

    jobs.onResult<Preview | undefined>("cwl-ping:preview", (result) => {
        if (result) preview = result;
    });

    function previewPing() {
        jobs.start<Preview | undefined>("cwl-ping:preview", "Checking who'd be pinged", async () => {
            try {
                const resp = await previewCwlPing({});
                if (resp.data) return resp.data.data;
                toast.error("Failed to load the preview", { description: errorMessage(resp.error) });
            } catch (e) {
                toast.error("Failed to load the preview", { description: errorMessage(e) });
            }
        });
    }

    jobs.onResult<boolean>("cwl-ping:run", (ran) => {
        if (!ran) return;
        preview = null;
        onRan();
    });

    function runPingNow() {
        jobs.start("cwl-ping:run", "Running CWL ping", async () => {
            try {
                const resp = await runCwlPingNow({});
                if (!resp.data) {
                    toast.error("Failed to run the CWL ping", { description: errorMessage(resp.error) });
                    return false;
                }
                const { usersPinged, clansPinged, skippedReason } = resp.data.data;
                if (skippedReason) toast.info("Nobody was pinged", { description: skippedReason });
                else
                    toast.success(`Pinged ${usersPinged} ${usersPinged === 1 ? "person" : "people"}`, {
                        description: `In ${clansPinged} clan${clansPinged === 1 ? "" : "s"}`,
                    });
                return true;
            } catch (e) {
                toast.error("Failed to run the CWL ping", { description: errorMessage(e) });
                return false;
            }
        });
    }
</script>

{#snippet job(key: string, label: string, Icon: Component, run: () => void, disabled = false)}
    {const running = $derived(jobs.running(key))}
    <Button class="flex-1 px-3" onclick={run} disabled={disabled || running}>
        {#if running}<Spinner class="size-4.5" />{:else}<Icon class="size-4.5" />{/if}{label}
    </Button>
{/snippet}

<div class="flex flex-col gap-5">
    <form {@attach attach} method="POST" class="flex flex-col gap-4">
        <Field
            {form}
            name="channelId"
            label="Channel"
            help={channelsError ? undefined : "The bot needs to see this channel and send messages in it."}
        >
            {#snippet children(props)}
                <div class="flex items-center gap-2">
                    <Select
                        {...props}
                        class="flex-1"
                        options={channels}
                        bind:value={$values.channelId}
                        placeholder={channelsError ? "Couldn't load the channels" : "Pick a channel"}
                        disabled={$submitting || !channels.length}
                    />
                    {#if $values.channelId && channelsGuildId}
                        <Button
                            size="icon"
                            variant="ghost"
                            href="https://discord.com/channels/{channelsGuildId}/{$values.channelId}"
                            target="_blank"
                            rel="noopener noreferrer"
                            tooltip="Open in Discord"
                            tooltipPlacement="top"
                        >
                            <SolarSquareArrowRightUp />
                        </Button>
                    {/if}
                </div>
                {#if channelsError}
                    <p class="text-xs {TONE_TEXT.red}" role="alert">
                        {channelsError}
                        <button type="button" class="font-medium text-taupe-100 underline underline-offset-2" onclick={loadChannels}>
                            Try again
                        </button>
                    </p>
                {/if}
            {/snippet}
        </Field>
        <Field {form} name="intervalMinutes" label="Minutes between checks" help="Between 1 and 240.">
            {#snippet children(props)}
                <Input {...props} type="number" bind:value={$values.intervalMinutes} min={1} max={240} disabled={$submitting} />
            {/snippet}
        </Field>
        <FormError {form} />
        <SubmitButton {form} requireChanges>Save reminders</SubmitButton>
    </form>

    <div class="flex flex-col gap-3">
        <p class="text-xs text-taupe-400">
            {#if ping.lastRunAt}
                <Tooltip title={formatDateTime(ping.lastRunAt)} placement="top"><span>Last run {formatRelativeTime(ping.lastRunAt)}</span></Tooltip>
                {ping.lastRunSummary ? `· ${ping.lastRunSummary}` : ""}
            {:else}
                Hasn't run yet.
            {/if}
        </p>
        <div class="flex flex-wrap gap-2">
            {@render job("cwl-ping:test", "Send a test", SolarPlain, testPing, !$values.channelId)}
            {@render job("cwl-ping:preview", "Preview", SolarEye, previewPing)}
            {@render job("cwl-ping:run", "Run now", SolarPlay, runPingNow)}
        </div>
        {#if preview}
            <div class="flex flex-col gap-2 rounded-2xl bg-taupe-800 p-4 text-sm" aria-live="polite">
                {#if preview.skippedReason}
                    <p class="text-taupe-300">{preview.skippedReason}</p>
                {:else if preview.clans.length === 0}
                    <p class="text-taupe-300">Everyone has joined. Nobody would be pinged in the {preview.clansChecked} clans checked.</p>
                {:else}
                    <p class="text-taupe-300">
                        A run now would ping {preview.usersPinged} people across {preview.clans.length} of {preview.clansChecked} clans.
                    </p>
                    <ul class="flex flex-col gap-1">
                        {#each preview.clans as clan (clan.tag)}
                            <li class="flex items-center justify-between gap-3">
                                <span class="truncate text-taupe-100">{clan.name} <span class="text-xs text-taupe-400">{clan.tag}</span></span>
                                <span class="shrink-0 text-taupe-400 tabular-nums">{clan.pending} missing</span>
                            </li>
                        {/each}
                    </ul>
                {/if}
            </div>
        {/if}
    </div>
</div>
