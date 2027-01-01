<script lang="ts">
    import Button from "#lib/components/ui/Button.svelte";
    import Panel from "#lib/components/ui/Panel.svelte";
    import Spinner from "#lib/components/ui/Spinner.svelte";
    import { TONE_TEXT } from "#lib/components/ui/tones.js";
    import { formatDateTime } from "#lib/utils.js";
    import { getAdminJobs, type GetAdminJobsResponse } from "@repo/clashofclans-client";
    import { onMount, type Component } from "svelte";
    import SimpleIconsDiscord from "~icons/simple-icons/discord";
    import SolarBell from "~icons/solar/bell-bing-bold-duotone";
    import SolarBroom from "~icons/solar/broom-bold-duotone";
    import SolarClipboardList from "~icons/solar/clipboard-list-bold-duotone";
    import SolarCupStar from "~icons/solar/cup-star-bold-duotone";
    import SolarDangerTriangle from "~icons/solar/danger-triangle-bold-duotone";
    import SolarGamepad from "~icons/solar/gamepad-bold-duotone";
    import SolarScale from "~icons/solar/scale-bold-duotone";
    import SolarShieldStar from "~icons/solar/shield-star-bold-duotone";
    import SolarUsersGroup from "~icons/solar/users-group-rounded-bold-duotone";

    type Job = GetAdminJobsResponse["data"]["jobs"][number];

    const REFRESH_MS = 15_000;
    const some =
        (one: string, many = `${one}s`) =>
        (n: number) =>
            `${n.toLocaleString()} ${n === 1 ? one : many}`;

    const JOBS: { name: Job["name"]; title: string; icon: Component; did: (count: number) => string }[] = [
        { name: "wars", title: "Live wars", icon: SolarShieldStar, did: some("clan") },
        { name: "clans", title: "Clan members and activity", icon: SolarUsersGroup, did: some("clan") },
        { name: "cwl-clans", title: "CWL clans and leagues", icon: SolarCupStar, did: some("clan") },
        { name: "cwl-rosters", title: "CWL rosters and attacks", icon: SolarClipboardList, did: some("clan") },
        { name: "accounts", title: "Linked accounts", icon: SolarGamepad, did: some("account") },
        { name: "weights", title: "War weights", icon: SolarScale, did: (n) => (n ? `${some("weight")(n)} changed` : "Nothing changed") },
        { name: "discord", title: "Discord names", icon: SimpleIconsDiscord, did: some("member") },
        { name: "strikes", title: "Strike reductions", icon: SolarDangerTriangle, did: (n) => `${some("clan")(n)} checked` },
        { name: "cwl-ping", title: "CWL reminders", icon: SolarBell, did: (n) => (n ? `${some("person", "people")(n)} pinged` : "Nobody to ping") },
        { name: "cleanup", title: "Old data cleanup", icon: SolarBroom, did: () => "Cleaned up" },
    ];

    let jobs = $state.raw<Map<string, Job> | null>(null);
    let failed = $state(false);
    let now = $state(Date.now());

    let latest = 0;

    export async function load() {
        const turn = ++latest;
        const resp = await getAdminJobs({}).catch(() => null);
        if (turn !== latest) return;
        failed = !resp?.data;
        if (resp?.data) jobs = new Map(resp.data.data.jobs.map((job) => [job.name, job]));
    }

    onMount(() => {
        void load();
        const clock = setInterval(() => (now = Date.now()), 1000);
        const refresh = setInterval(() => document.hidden || void load(), REFRESH_MS);
        return () => {
            clearInterval(clock);
            clearInterval(refresh);
        };
    });

    function span(ms: number) {
        const seconds = Math.max(0, Math.round(ms / 1000));
        if (seconds < 60) return `${seconds}s`;
        if (seconds < 3600) return `${Math.round(seconds / 60)}m`;
        if (seconds < 86_400) return `${Math.round(seconds / 3600)}h`;
        return `${Math.round(seconds / 86_400)}d`;
    }
    const ago = (at: string) => (now - Date.parse(at) < 5000 ? "just now" : `${span(now - Date.parse(at))} ago`);
    const until = (at: string) => (Date.parse(at) - now < 1000 ? "now" : `in ${span(Date.parse(at) - now)}`);

    const broken = $derived([...(jobs?.values() ?? [])].filter((job) => job.failed).length);
</script>

<Panel title="Automatic updates" subtitle="The site runs these by itself.">
    {#snippet actions()}
        {#if failed}
            <Button size="sm" onclick={load}>Try again</Button>
        {:else if jobs}
            <p class="text-xs font-medium {broken ? TONE_TEXT.red : TONE_TEXT.green}">{broken ? `${broken} failing` : "All working"}</p>
        {/if}
    {/snippet}
    {#if failed && !jobs}
        <p class="text-sm text-taupe-400" role="alert">Couldn't load the updates.</p>
    {:else}
        <ul class="grid grid-cols-1 gap-x-10 gap-y-3 md:grid-cols-2 2xl:grid-cols-3">
            {#each JOBS as { name, title, icon: Icon, did } (name)}
                {const job = $derived(jobs?.get(name))}
                <li class="flex min-h-10 min-w-0 items-center gap-3">
                    <Icon class="size-6 shrink-0 text-taupe-400" />
                    <div class="min-w-0 flex-1">
                        <h3 class="truncate text-sm font-medium text-taupe-100">{title}</h3>
                        {#if !job}
                            <p class="flex h-4 items-center"><span class="h-3 w-32 skeleton"></span></p>
                        {:else if job.lastAt}
                            <p class="truncate text-xs text-taupe-400 tabular-nums">
                                {job.count === null ? "" : `${did(job.count)} · `}<span data-tip={formatDateTime(job.lastAt)}>{ago(job.lastAt)}</span>
                            </p>
                        {:else}
                            <p class="truncate text-xs text-taupe-400">Hasn't run yet</p>
                        {/if}
                    </div>
                    {#if job}
                        <p class="flex shrink-0 items-center gap-1.5 text-xs font-medium text-taupe-200 tabular-nums">
                            {#if !job.nextAt}
                                <span class="text-taupe-500">Off</span>
                            {:else if job.running}
                                <Spinner class="size-3.5" />Updating
                            {:else if job.failed}
                                <span class={TONE_TEXT.red}>Failed, retry {until(job.nextAt)}</span>
                            {:else}
                                <span data-tip={formatDateTime(job.nextAt)}>Next {until(job.nextAt)}</span>
                            {/if}
                        </p>
                    {/if}
                </li>
            {/each}
        </ul>
    {/if}
</Panel>
