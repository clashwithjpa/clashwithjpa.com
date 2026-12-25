<script lang="ts">
    import FrameBar from "#lib/components/dock/FrameBar.svelte";
    import SidePanel from "#lib/components/shell/SidePanel.svelte";
    import Button from "#lib/components/ui/Button.svelte";
    import ConfirmationDialog from "#lib/components/ui/ConfirmationDialog.svelte";
    import PageHeader from "#lib/components/ui/PageHeader.svelte";
    import Select from "#lib/components/ui/Select.svelte";
    import Seo from "#lib/components/ui/Seo.svelte";
    import { TABLE, TABLE_ROW } from "#lib/components/ui/table/card.js";
    import Tabs from "#lib/components/ui/Tabs.svelte";
    import { toast } from "#lib/toast.js";
    import { errorMessage } from "#lib/utils.js";
    import { listNames } from "#lib/utils/names.js";
    import { overlayScrollbar } from "#lib/utils/overlayScrollbar.js";
    import { replaceState } from "$app/navigation";
    import { page } from "$app/state";
    import {
        clearStrikes,
        getStrikeBoard,
        getStrikeClans,
        postStrikeNotice,
        postStrikes,
        removeStrike,
        sendStrikePost,
        skipStrikeSuggestions,
        updateStrikeConfig,
        type GetStrikeClansResponse,
    } from "@repo/clashofclans-client";
    import { onMount, tick } from "svelte";
    import SolarAdd from "~icons/solar/add-linear";
    import SolarBell from "~icons/solar/bell-bold-duotone";
    import SolarCalendar from "~icons/solar/calendar-bold-duotone";
    import SolarClose from "~icons/solar/close-linear";
    import SolarDangerTriangle from "~icons/solar/danger-triangle-bold-duotone";
    import SolarLightbulb from "~icons/solar/lightbulb-bold-duotone";
    import SolarPlain from "~icons/solar/plain-bold-duotone";
    import SolarRefresh from "~icons/solar/refresh-linear";
    import SolarTuning from "~icons/solar/tuning-2-bold-duotone";
    import AddStrikes from "./AddStrikes.svelte";
    import CurrentStrikes from "./CurrentStrikes.svelte";
    import PostDialog, { type PostRequest } from "./PostDialog.svelte";
    import RulesForm from "./RulesForm.svelte";
    import SeasonProgress from "./SeasonProgress.svelte";
    import Skipped from "./Skipped.svelte";
    import {
        clanLabel,
        plural,
        pts,
        type Board,
        type Draft,
        type StrikeConfig,
        type StrikePlayer,
        type UnsentPost,
        type Suggestion,
    } from "./strikes";
    import Suggestions from "./Suggestions.svelte";
    import UnsentPostBar from "./UnsentPostBar.svelte";

    type Tab = "suggested" | "current" | "season";

    const HALF_SEASON_MS = 14 * 86_400_000;

    let { data } = $props();

    let clans = $state.raw<GetStrikeClansResponse["data"]["clans"]>([]);
    let tag = $state("");
    let board = $state.raw<Board | null>(null);
    // A panel sliding out still reads its props, so this one is never cleared.
    let panelBoard = $state.raw<Board | null>(null);
    let issue = $state("");
    let tab = $state<Tab>("suggested");
    let picked = $state.raw<Record<string, number>>({});
    let behind = $state.raw<string[]>([]);
    let half = $state(true);
    let removing = $state.raw<{ player: StrikePlayer; entry: StrikePlayer["entries"][number] } | null>(null);
    let removeOpen = $state(false);
    let clearOpen = $state(false);
    let panelRun = $state(0);

    let dialog: PostDialog;
    let addPanel: SidePanel;
    let rulesPanel: SidePanel;
    let request = 0;

    const clanName = $derived(board ? clanLabel(board.clan) : "");
    const items = $derived(board?.suggestions.flatMap((group) => group.items.map((item) => ({ ...item, context: group.title }))) ?? []);
    const drafts = $derived(
        items
            .filter((item) => item.key in picked)
            .map(({ key, player, reason, context }): Draft => ({
                key,
                player,
                playerTag: player.tag,
                playerName: player.name,
                points: picked[key]!,
                reason,
                context,
            })),
    );
    const reminded = $derived(board?.season.members.filter((m) => behind.includes(m.tag)) ?? []);
    const count = (n: number | undefined) => n || undefined;

    async function load(fresh = false) {
        const token = ++request;
        issue = "";
        if (fresh) {
            board = null;
            picked = {};
            behind = [];
        }
        try {
            const resp = await getStrikeBoard({ path: { tag } });
            if (token !== request) return;
            if (!resp.data) throw new Error(errorMessage(resp.error) ?? "Couldn't load strikes.");
            board = panelBoard = resp.data.data;
            if (fresh) half = new Date(board.season.endsAt).getTime() - Date.now() > HALF_SEASON_MS;
            const known = new Set(items.map((item) => item.key));
            picked = Object.fromEntries(Object.entries(picked).filter(([key]) => known.has(key)));
        } catch (e) {
            if (token === request) issue = errorMessage(e) ?? "Couldn't load strikes.";
        }
    }

    async function loadClans() {
        issue = "";
        try {
            const resp = await getStrikeClans({});
            if (!resp.data) throw new Error(errorMessage(resp.error) ?? "Couldn't load the clans.");
            clans = resp.data.data.clans;
            const wanted = `#${page.url.searchParams.get("clan") ?? ""}`.toUpperCase();
            tag = clans.find((clan) => clan.tag.toUpperCase() === wanted)?.tag ?? clans[0]?.tag ?? "";
            if (tag) await load(true);
            else issue = "Add a clan under Clans first.";
        } catch (e) {
            issue = errorMessage(e) ?? "Couldn't load the clans.";
        }
    }
    onMount(loadClans);

    function pickClan(next: string) {
        if (!next || next === board?.clan.tag) return;
        tag = next;
        addPanel.close();
        rulesPanel.close();
        replaceState(`?clan=${encodeURIComponent(next.replace(/^#/, ""))}`, page.state);
        void load(true);
    }

    async function openPanel(panel: SidePanel) {
        panelRun++;
        await tick();
        panel.open();
    }

    async function post(next: PostRequest, { note, notify }: { note: string | null; notify: boolean }) {
        const strikes = next.kind === "strikes";
        const names = strikes ? [...new Set(next.drafts.map((d) => d.player.name))] : next.members.map((m) => m.name);
        try {
            const resp = strikes
                ? await postStrikes({ path: { tag }, body: { entries: next.drafts.map(({ player: _, ...entry }) => entry), note, notify } })
                : await postStrikeNotice({ path: { tag }, body: { playerTags: next.members.map((m) => m.tag), half: next.half, note, notify } });
            if (!resp.data) throw new Error(errorMessage(resp.error) ?? "Nothing was posted.");
            const { discord, discordError } = resp.data.data;
            const title = strikes ? `Strikes posted for ${listNames(names)}` : `Reminded ${listNames(names)}`;
            if (discord === "failed") {
                toast.warning("Saved, but not on Discord", { description: `${discordError}. You can try again at the top of this page.` });
            } else
                toast.success(title, {
                    description: discord === "sent" ? `${clanName}, and everyone linked was pinged` : `${clanName}, only on the site`,
                });
            if (strikes) picked = {};
            else behind = [];
            addPanel.close();
            void load();
        } catch (e) {
            toast.error(strikes ? "Couldn't post the strikes" : "Couldn't post the reminder", { description: errorMessage(e) });
            void load();
            return false;
        }
    }

    function shift(from: Board, keys: string[], hide: boolean): Board {
        const moving = new Set(keys);
        const split = (groups: Suggestion[], take: boolean) =>
            groups.map((g) => ({ ...g, items: g.items.filter((item) => moving.has(item.key) === take) })).filter((g) => g.items.length);
        const [source, target] = hide ? [from.suggestions, from.skipped] : [from.skipped, from.suggestions];
        const moved = split(source, true);
        const merged = [
            ...target.map((g) => ({ ...g, items: [...g.items, ...(moved.find((m) => m.id === g.id)?.items ?? [])] })),
            ...moved.filter((m) => !target.some((g) => g.id === m.id)),
        ].sort((a, b) => b.at.localeCompare(a.at));
        const rest = split(source, false);
        return { ...from, suggestions: hide ? rest : merged, skipped: hide ? merged : rest };
    }

    async function skip(group: Suggestion, keys: string[], hide = true, clan = tag) {
        const move = (hidden: boolean) => {
            if (board?.clan.tag === clan) board = shift(board, keys, hidden);
        };
        move(hide);
        if (hide) picked = Object.fromEntries(Object.entries(picked).filter(([key]) => !keys.includes(key)));
        try {
            const resp = await skipStrikeSuggestions({ path: { tag: clan }, body: { keys, skip: hide } });
            if (!resp.data) throw new Error(errorMessage(resp.error));
            const names = [...new Set(group.items.filter((item) => keys.includes(item.key)).map((item) => item.player.name))];
            toast.success(`${hide ? "Skipped" : "Restored"} ${plural(keys.length, "suggestion")}`, {
                description: `${listNames(names)}, ${group.title}`,
                action: hide ? { label: "Undo", onClick: () => void skip(group, keys, false, clan) } : undefined,
            });
        } catch (e) {
            move(!hide);
            toast.error(hide ? "Couldn't skip those" : "Couldn't restore those", { description: errorMessage(e) });
        }
    }

    async function remove() {
        if (!removing) return;
        const { player, entry } = removing;
        try {
            const resp = await removeStrike({ path: { tag, id: entry.id } });
            if (!resp.data) throw new Error(errorMessage(resp.error));
            const { total } = resp.data.data;
            toast.success(`Strike removed from ${player.name}`, { description: total ? `${pts(total)} left` : "No strikes left" });
            await load();
        } catch (e) {
            toast.error(`Couldn't remove ${player.name}'s strike`, { description: errorMessage(e) });
            return false;
        }
    }

    async function clear() {
        try {
            const resp = await clearStrikes({ path: { tag } });
            if (!resp.data) throw new Error(errorMessage(resp.error));
            const { cleared } = resp.data.data;
            toast.success(`Strikes cleared in ${clanName}`, { description: `${plural(cleared, "member")} back to zero` });
            await load();
        } catch (e) {
            toast.error(`Couldn't clear the strikes in ${clanName}`, { description: errorMessage(e) });
            return false;
        }
    }

    async function resend(target: UnsentPost) {
        try {
            const resp = await sendStrikePost({ path: { tag, id: target.id } });
            if (!resp.data) throw new Error(errorMessage(resp.error));
            const { discord, discordError } = resp.data.data;
            if (discord === "sent") toast.success("Posted in Discord", { description: listNames(target.players) });
            else toast.error("Still couldn't post in Discord", { description: discordError ?? undefined });
        } catch (e) {
            toast.error("Couldn't post in Discord", { description: errorMessage(e) });
        }
        await load();
    }

    async function saveRules(config: StrikeConfig, copyTo: string[]) {
        try {
            const resp = await updateStrikeConfig({ path: { tag }, body: { ...config, copyTo } });
            if (!resp.data) throw new Error(errorMessage(resp.error));
            const copied = clans.filter((clan) => copyTo.includes(clan.tag)).map(clanLabel);
            toast.success(`Strike rules saved for ${clanName}`, { description: copied.length ? `Copied to ${listNames(copied)}` : undefined });
            rulesPanel.close();
            await load();
        } catch (e) {
            toast.error(`Couldn't save the rules for ${clanName}`, { description: errorMessage(e) });
            return false;
        }
    }
</script>

<Seo title="Strikes" description="Give strikes and remind members who are behind" />

<div class="relative flex size-full flex-col">
    <div {@attach overlayScrollbar} class="min-h-0 flex-1 overflow-auto p-4 [--bar-end:1.25rem] [--bar-start:1.25rem] lg:p-6">
        <div class="@container flex min-w-0 flex-col gap-4">
            <PageHeader title="Strikes" subtitle="Check what the site found, then post it to the public page and Discord.">
                {#snippet actions()}
                    <Select
                        bind:value={() => tag, pickClan}
                        options={clans.map((clan) => ({ value: clan.tag, label: clanLabel(clan), icon: clan.badge ?? undefined }))}
                        placeholder="Clan"
                        aria-label="Clan"
                        class="min-w-0 flex-1 @4xl:max-w-56"
                    />
                    {#if data.canEditRules}
                        <Button class="px-2.5 @lg:px-4" disabled={!board} onclick={() => openPanel(rulesPanel)}>
                            <SolarTuning class="size-5" /><span class="sr-only @lg:not-sr-only">Rules</span>
                        </Button>
                    {/if}
                    <Button variant="success" disabled={!board} onclick={() => openPanel(addPanel)}><SolarAdd class="size-5" />Add strikes</Button>
                {/snippet}
            </PageHeader>

            {#if board?.clan.hasChannel}
                {#each board.unsent as post (post.id)}<UnsentPostBar {post} onSend={resend} />{/each}
            {/if}

            <Tabs
                label="Show"
                options={[
                    { key: "suggested", label: "Suggested", icon: SolarLightbulb, count: count(items.length) },
                    { key: "current", label: "Current", icon: SolarDangerTriangle, count: count(board?.players.length) },
                    { key: "season", label: "Season", icon: SolarCalendar },
                ]}
                bind:value={tab}
            />

            {#if issue && !board}
                <div class="flex flex-col items-center gap-4 py-12 text-center" role="alert">
                    <p class="text-sm text-taupe-400">{issue}</p>
                    <Button onclick={() => (tag ? load(true) : loadClans())}><SolarRefresh class="size-4.5" />Try again</Button>
                </div>
            {:else if !board}
                <div class={TABLE} aria-busy="true" aria-label="Loading strikes">
                    {#each { length: 7 }, i (i)}
                        <div class={TABLE_ROW}>
                            <span class="size-5 skeleton rounded-md"></span>
                            <span class="size-8 skeleton rounded-full"></span>
                            <span class="flex flex-1 flex-col gap-1.5">
                                <span class="h-3.5 w-32 skeleton"></span>
                                <span class="h-3 w-52 max-w-full skeleton"></span>
                            </span>
                            <span class="h-7 w-21 skeleton rounded-lg"></span>
                        </div>
                    {/each}
                </div>
            {:else}
                {#key tab}
                    <div class="animate-in duration-200 fade-in">
                        {#if tab === "suggested"}
                            <div class="flex flex-col gap-3">
                                {#if board.skipped.length}
                                    <Skipped groups={board.skipped} onRestore={(group, keys) => skip(group, keys, false)} />
                                {/if}
                                <Suggestions groups={board.suggestions} bind:picked onSkip={skip} />
                            </div>
                        {:else if tab === "current"}
                            <CurrentStrikes
                                players={board.players}
                                kickAt={board.config.kickAt}
                                onRemove={(player, entry) => {
                                    removing = { player, entry };
                                    removeOpen = true;
                                }}
                                onClear={() => (clearOpen = true)}
                            />
                        {:else}
                            <SeasonProgress season={board.season} bind:half bind:picked={behind} />
                        {/if}
                    </div>
                {/key}
            {/if}
        </div>
    </div>

    {#if tab === "suggested" && drafts.length}
        <FrameBar label="Picked strikes">
            <span class="mr-auto text-sm font-medium text-taupe-100 tabular-nums">{drafts.length} picked</span>
            <Button variant="success" onclick={() => dialog.show({ kind: "strikes", drafts })}><SolarPlain class="size-5" />Review and post</Button>
            <Button variant="ghost" size="icon" class="size-10 rounded-2xl" onclick={() => (picked = {})} tooltip="Clear"><SolarClose /></Button>
        </FrameBar>
    {:else if tab === "season" && reminded.length}
        <FrameBar label="Picked members">
            <span class="mr-auto text-sm font-medium text-taupe-100 tabular-nums">{reminded.length} picked</span>
            <Button variant="warning" onclick={() => dialog.show({ kind: "notice", members: reminded, half })}>
                <SolarBell class="size-5" />Remind them
            </Button>
            <Button variant="ghost" size="icon" class="size-10 rounded-2xl" onclick={() => (behind = [])} tooltip="Clear"><SolarClose /></Button>
        </FrameBar>
    {/if}
</div>

<PostDialog
    bind:this={dialog}
    {clanName}
    hasChannel={!!board?.clan.hasChannel}
    channelHref={data.canEditRules ? `/admin/clans?clan=${encodeURIComponent(tag.replace(/^#/, ""))}` : undefined}
    onRecheckChannel={load}
    onPost={post}
/>

<SidePanel bind:this={addPanel} title="Add strikes" description={clanName}>
    {#if panelBoard}
        {#key panelRun}
            <AddStrikes
                members={panelBoard.season.members}
                rules={panelBoard.config.rules}
                onReview={(next) => dialog.show({ kind: "strikes", drafts: next })}
            />
        {/key}
    {/if}
</SidePanel>

<SidePanel bind:this={rulesPanel} title="Strike rules" description={clanName}>
    {#if panelBoard}
        {#key panelRun}<RulesForm
                config={panelBoard.config}
                {clanName}
                others={clans.filter((clan) => clan.tag !== panelBoard?.clan.tag)}
                autoRules={panelBoard.autoRules}
                needs={panelBoard.season}
                onSave={saveRules}
            />{/key}
    {/if}
</SidePanel>

<ConfirmationDialog
    bind:open={removeOpen}
    title="Remove this strike?"
    description={removing
        ? `${removing.player.name} loses "${removing.entry.reason}"${removing.entry.context ? ` (${removing.entry.context})` : ""}. The Discord message stays up.`
        : ""}
    confirmText="Remove"
    tone="danger"
    onConfirm={remove}
/>

<ConfirmationDialog
    bind:open={clearOpen}
    title="Clear all strikes in {clanName}?"
    description="{plural(
        board?.players.length ?? 0,
        'member',
    )} with strikes will go back to zero. This can't be undone, and nothing is posted in Discord."
    confirmText="Clear all"
    tone="danger"
    onConfirm={clear}
/>
