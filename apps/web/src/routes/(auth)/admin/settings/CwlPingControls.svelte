<script lang="ts">
    import Field from "#lib/components/form/Field.svelte";
    import FormError from "#lib/components/form/FormError.svelte";
    import { spaForm } from "#lib/components/form/spaForm.js";
    import SubmitButton from "#lib/components/form/SubmitButton.svelte";
    import Button from "#lib/components/ui/Button.svelte";
    import type { Option } from "#lib/components/ui/Select.svelte";
    import Select from "#lib/components/ui/Select.svelte";
    import Spinner from "#lib/components/ui/Spinner.svelte";
    import TimeDial from "#lib/components/ui/TimeDial.svelte";
    import { TONE_TEXT } from "#lib/components/ui/tones.js";
    import Tooltip from "#lib/components/ui/Tooltip.svelte";
    import { channelOptions } from "#lib/discord/options.js";
    import { jobs } from "#lib/jobs.svelte.js";
    import { toast } from "#lib/toast.js";
    import { errorMessage, formatDateTime, formatRelativeTime } from "#lib/utils.js";
    import { getCwlPingChannels, runCwlPingNow, testCwlPing, updateCwlPingSettings } from "@repo/clashofclans-client";
    import { untrack, type Component } from "svelte";
    import { z } from "zod";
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

    let channels = $state<Option[]>([]);
    let channelsGuildId = $state("");
    let channelsError = $state<string | null>(null);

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
            intervalMinutes: z.number().default(30),
        }),
        {
            initial: untrack(() => ({ channelId: ping.channelId ?? "", intervalMinutes: ping.intervalMinutes ?? 30 })),
            guard: true,
            onSubmit: async (values, { fieldErrors }) => {
                const body = { channelId: values.channelId || null, intervalMinutes: values.intervalMinutes };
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

    const DAY_MINUTES = 24 * 60;
    const plural = (n: number, one: string) => `${n} ${n === 1 ? one : `${one}s`}`;
    function duration(minutes: number) {
        if (minutes % 60) return minutes < 60 ? plural(minutes, "minute") : `${Math.floor(minutes / 60)}h ${minutes % 60}m`;
        return plural(minutes / 60, "hour");
    }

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

    jobs.onResult<boolean>("cwl-ping:run", (ran) => {
        if (ran) onRan();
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
        <Field {form} name="intervalMinutes" label="Remind every" class="@container">
            {#snippet children({ id })}
                {const every = $derived(duration($values.intervalMinutes))}
                <div class="flex flex-col items-center gap-3 text-center @sm:flex-row @sm:gap-6 @sm:text-left">
                    <TimeDial {id} label="Remind every" valueText={every} bind:value={$values.intervalMinutes} disabled={$submitting} />
                    <div class="flex min-w-0 flex-col gap-1">
                        <p class="text-2xl font-semibold text-taupe-50 tabular-nums">{every}</p>
                        <p class="text-xs text-taupe-400">
                            Up to {plural(Math.floor(DAY_MINUTES / $values.intervalMinutes), "ping")} a day for someone who hasn't joined.
                        </p>
                    </div>
                </div>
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
            {@render job("cwl-ping:run", "Run now", SolarPlay, runPingNow)}
        </div>
    </div>
</div>
