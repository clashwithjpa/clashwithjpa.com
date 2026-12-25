<script lang="ts" module>
    export type PostRequest = { kind: "strikes"; drafts: Draft[] } | { kind: "notice"; members: SeasonMember[]; half: boolean };
</script>

<script lang="ts">
    import Avatar from "#lib/components/ui/Avatar.svelte";
    import Dialog from "#lib/components/ui/Dialog.svelte";
    import NoteEditor from "#lib/components/ui/NoteEditor.svelte";
    import Toggle from "#lib/components/ui/Toggle.svelte";
    import { TONE_TEXT } from "#lib/components/ui/tones.js";
    import type { Role } from "#lib/config/roles.js";
    import { cn } from "#lib/utils.js";
    import { overlayScrollbar } from "#lib/utils/overlayScrollbar.js";
    import { plural, signed, type Draft, type Person, type SeasonMember } from "./strikes";

    let {
        clanName,
        hasChannel,
        channelHref,
        onRecheckChannel,
        onPost,
    }: {
        clanName: string;
        hasChannel: boolean;
        channelHref?: string;
        onRecheckChannel: () => Promise<void>;
        /** Resolve to `false` to keep the dialog open. */
        onPost: (request: PostRequest, options: { note: string | null; notify: boolean }) => Promise<unknown>;
    } = $props();

    let open = $state(false);
    let request = $state.raw<PostRequest>({ kind: "strikes", drafts: [] });
    let note = $state("");
    let notify = $state(true);

    export function show(next: PostRequest) {
        request = next;
        note = "";
        notify = hasChannel;
        open = true;
    }

    const rows = $derived.by(() => {
        if (request.kind === "notice") return request.members.map((m) => ({ player: m as Person, points: 0, what: [] as string[] }));
        const people = new Map<string, { player: Person; points: number; what: string[] }>();
        for (const { player, points, reason } of request.drafts as Draft[]) {
            const row = people.get(player.tag) ?? { player, points: 0, what: [] };
            row.points += points;
            row.what.push(reason);
            people.set(player.tag, row);
        }
        return [...people.values()];
    });
    const linked = $derived(new Set(rows.flatMap((r) => r.player.owner?.discordId ?? [])).size);
    const unlinked = $derived(rows.filter((r) => !r.player.owner).length);
    const strikes = $derived(request.kind === "strikes");
    const pings = $derived.by(() => {
        if (!linked) return "None of them are linked to a member, so nobody gets pinged.";
        const rest = unlinked ? ` ${unlinked === 1 ? "1 isn't" : `${unlinked} aren't`} linked, so only the name shows.` : "";
        return `Pings ${plural(linked, "member")}.${rest}`;
    });

    async function recheckChannel() {
        if (document.hidden || !open || hasChannel) return;
        await onRecheckChannel();
        if (hasChannel) notify = true;
    }
</script>

<svelte:document onvisibilitychange={recheckChannel} />

<Dialog
    bind:open
    title={strikes ? `Post strikes for ${plural(rows.length, "player")}` : `Remind ${plural(rows.length, "member")}`}
    description={strikes
        ? `They show on the public strike page of ${clanName} right away.`
        : "Tells them they're behind this season. Nobody gets a strike."}
    confirmText={notify ? "Post and ping" : "Post on the site"}
    onConfirm={() => onPost(request, { note: note.trim() || null, notify })}
>
    <div class="flex flex-col gap-4">
        <div class="relative">
            <ul {@attach overlayScrollbar} class="flex max-h-52 flex-col overflow-y-auto rounded-2xl bg-taupe-800 px-3.5 py-2 text-sm">
                {#each rows as row (row.player.tag)}
                    <li class="flex items-center gap-3 py-1.5" data-avatar-host>
                        {#if row.player.owner}
                            {const owner = $derived(row.player.owner)}
                            <Avatar src={owner.image} discordId={owner.discordId} role={(owner.role as Role) || "unverified"} size="xs" />
                        {:else}
                            <Avatar ghost size="xs" />
                        {/if}
                        <span class="flex min-w-0 flex-1 flex-col">
                            <span class="truncate font-medium text-taupe-100">{row.player.name}</span>
                            {#if row.what.length}<span class="text-xs text-taupe-400">{row.what.join(", ")}</span>{/if}
                        </span>
                        {#if row.points}
                            <span class={cn("font-semibold tabular-nums", TONE_TEXT[row.points > 0 ? "red" : "green"])}>{signed(row.points)}</span>
                        {/if}
                    </li>
                {/each}
            </ul>
        </div>
        {#key request}<NoteEditor label="Note" bind:value={note} max={500} placeholder="Optional" />{/key}
        <div class="flex items-center justify-between gap-4">
            <div class="flex min-w-0 flex-col gap-0.5">
                <span class="text-sm font-medium text-taupe-100">Post in Discord</span>
                <span class="text-xs text-taupe-400">
                    {#if hasChannel}
                        {pings}
                    {:else if channelHref}
                        <a
                            href={channelHref}
                            target="_blank"
                            class="rounded-md text-taupe-200 underline decoration-taupe-500 underline-offset-2 transition-colors duration-200 outline-none hover:text-taupe-50 hover:decoration-taupe-200 focus-visible:ring-2 focus-visible:ring-taupe-400/70"
                        >
                            Pick a strike log channel
                        </a> for this clan first.
                    {:else}
                        This clan has no strike log channel yet. Ask an admin to pick one.
                    {/if}
                </span>
            </div>
            <Toggle bind:checked={notify} disabled={!hasChannel} label="Post in Discord" />
        </div>
    </div>
</Dialog>
