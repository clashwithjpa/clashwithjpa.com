<script lang="ts">
    import Button from "#lib/components/ui/Button.svelte";
    import Input from "#lib/components/ui/Input.svelte";
    import Select from "#lib/components/ui/Select.svelte";
    import { Sidebar, sidebarStore } from "#lib/components/ui/sidebar/index.js";
    import TownHall from "#lib/components/ui/TownHall.svelte";
    import { toast } from "#lib/toast.js";
    import { errorMessage } from "#lib/utils.js";
    import { PUBLIC_SERVER_URL } from "$app/env/public";
    import { createCommunityPost, previewCommunityLink, updateCommunityPost, type PreviewCommunityLinkResponse } from "@repo/clashofclans-client";
    import TablerSend from "~icons/tabler/send";
    import ArmyPreview from "./ArmyPreview.svelte";
    import { halls, type Post } from "./community";
    import Notes from "./Notes.svelte";
    import RecentAttacks from "./RecentAttacks.svelte";

    let { onSaved }: { onSaved: (kind: Post["kind"]) => void } = $props();
    let sidebar: Sidebar;
    let initial = $state<Post | null>(null);
    let title = $state("");
    let link = $state("");
    let notes = $state("");
    let hall = $state("");
    let files = $state<FileList>();
    let screenshot = $state("");
    let saving = $state(false);
    let preview = $state<PreviewCommunityLinkResponse["data"]>();
    let issue = $state("");
    let recentOpen = $state(false);
    let showNotes = $state(false);

    function resetDraft(post: Post | null) {
        initial = post;
        title = post?.title ?? "";
        link = post?.link ?? "";
        notes = post?.notesMarkdown ?? "";
        hall = post?.townHall?.toString() ?? "";
        files = undefined;
        recentOpen = false;
        showNotes = false;
    }

    export function open(post: Post | null = null) {
        resetDraft(post);
        sidebar.open(post ? String(post.id) : "share");
    }

    $effect(() => {
        if (!sidebarStore.content) resetDraft(null);
    });

    $effect(() => {
        const value = link.trim();
        const originalKind = initial?.kind;
        preview = undefined;
        issue = "";
        if (!value) return;
        let active = true;
        const timer = setTimeout(async () => {
            try {
                const response = await previewCommunityLink({ body: { link: value } });
                if (!active) return;
                if (!response.data) throw new Error(errorMessage(response.error) ?? "Invalid Clash link.");
                const result = response.data.data;
                if (originalKind && originalKind !== result.kind) throw new Error("Use a link of the same type as the original post.");
                preview = result;
            } catch (e) {
                if (active) issue = errorMessage(e) ?? "Could not load preview.";
            }
        }, 300);
        return () => {
            active = false;
            clearTimeout(timer);
        };
    });
    $effect(() => {
        const file = files?.[0];
        screenshot = "";
        if (!file) return;
        if (file.size > 5 * 1024 * 1024) {
            toast.error("Choose an image under 5 MB.");
            return;
        }
        const reader = new FileReader();
        reader.onload = () => (screenshot = String(reader.result));
        reader.onerror = () => toast.error("Could not read screenshot.");
        reader.readAsDataURL(file);
        return () => reader.abort();
    });
    const ready = $derived(!!preview && !!title.trim() && (preview.kind === "army" || !!screenshot || (!!initial && !files?.length)));
    async function submit() {
        if (!preview || !ready || saving) return;
        saving = true;
        const { kind } = preview;
        const body = {
            title: title.trim(),
            link: link.trim(),
            notesMarkdown: notes.trim(),
            townHall: kind === "army" && hall ? Number(hall) : null,
            screenshot: kind === "base" && screenshot ? screenshot.split(",")[1] : undefined,
        };
        try {
            const result = initial
                ? await updateCommunityPost({ path: { id: initial.id }, body: { ...body, revision: initial.revision } })
                : await createCommunityPost({ body });
            if (!result.data) throw new Error(errorMessage(result.error) ?? "Check the link, notes and image.");
            toast.success(initial ? "Post updated" : kind === "army" ? "Army shared" : "Base shared");
            sidebar.close();
            onSaved(kind);
        } catch (e) {
            toast.error(errorMessage(e) ?? "Could not save post.");
        } finally {
            saving = false;
        }
    }
</script>

<Sidebar bind:this={sidebar}>
    <form
        class="flex min-w-0 flex-col gap-5"
        onsubmit={(e) => {
            e.preventDefault();
            void submit();
        }}
    >
        <header class="flex items-center justify-between gap-2">
            <h2 class="pr-9 text-2xl font-bold">{initial ? "Edit post" : "Share with the community"}</h2>
        </header>
        <div class="flex flex-col gap-2">
            <div class="flex flex-wrap items-center justify-between gap-2">
                <label for="share-link" class="text-sm font-medium">Army or base link</label>
                {#if !initial}
                    <button
                        type="button"
                        class="cursor-pointer text-xs text-stone-300 underline decoration-stone-600 underline-offset-4 hover:text-stone-50"
                        aria-expanded={recentOpen}
                        onclick={() => (recentOpen = !recentOpen)}
                    >
                        {recentOpen ? "Close attacks" : "Recent attacks"}
                    </button>
                {/if}
            </div>
            {#if recentOpen}
                <RecentAttacks
                    onChoose={(value) => {
                        link = value;
                        recentOpen = false;
                    }}
                />
            {/if}
            <Input type="url" id="share-link" bind:value={link} maxlength={2048} placeholder="https://link.clashofclans.com/…" required />
            {#if issue}<p role="alert" class="text-sm text-red-300">{issue}</p>
            {:else if preview}
                {#if preview.duplicate && !initial}<p class="text-xs text-amber-300">You’ve already shared this link.</p>{/if}
                {#if preview.army}
                    <div class="rounded-lg border border-stone-700 bg-stone-900 p-3"><ArmyPreview army={preview.army} /></div>
                {:else}
                    <div class="flex items-center gap-2 text-sm">
                        <TownHall level={preview.townHall} class="size-10" />TH {preview.townHall} · {preview.layoutType === "WB"
                            ? "War Base"
                            : "Home Village"}
                    </div>
                    <label for="base-image" class="text-sm font-medium">Screenshot of the full layout</label>
                    <Input id="base-image" type="file" accept="image/png,image/jpeg,image/webp" bind:files />
                    <p class="text-xs text-stone-400">PNG, JPEG or WebP up to 5 MB. {initial ? "Leave empty to keep the current image." : ""}</p>
                    {#if screenshot || initial}
                        <img
                            class="max-h-60 w-full rounded-lg object-contain"
                            alt="Base preview"
                            src={screenshot || `${PUBLIC_SERVER_URL}/community/posts/${initial?.id}/media/thumbnail`}
                        />
                    {/if}
                {/if}
            {:else if link.trim()}<p class="text-sm text-stone-400">Loading preview…</p>
            {:else}<p class="text-xs text-stone-400">Paste a link copied from Clash of Clans to preview it.</p>{/if}
        </div>
        <div class="flex flex-col gap-2">
            <label for="post-title" class="text-sm font-medium">Title</label>
            <Input
                id="post-title"
                required
                bind:value={title}
                maxlength={100}
                placeholder={preview?.kind === "base" ? "Anti-3 star war base" : "Dragon blimp attack"}
            />
        </div>
        {#if preview?.army}
            <div class="flex flex-col gap-2">
                <span class="text-sm font-medium">Recommended Town Hall</span>
                <Select options={[{ value: "", label: "Any Town Hall" }, ...halls]} bind:value={hall} />
            </div>
        {/if}
        <div class="flex flex-col gap-2">
            <div class="flex items-center justify-between">
                <label for="post-notes" class="text-sm font-medium">Notes</label>
                <button class="cursor-pointer text-xs text-stone-400 hover:text-stone-100" type="button" onclick={() => (showNotes = !showNotes)}>
                    {showNotes ? "Write" : "Preview"}
                </button>
            </div>
            {#if showNotes}
                <div class="min-h-32 rounded-lg border border-stone-700 bg-stone-900 p-3"><Notes text={notes || "No notes yet."} /></div>
            {:else}
                <textarea
                    id="post-notes"
                    bind:value={notes}
                    maxlength={4000}
                    class="min-h-32 rounded-lg border-2 border-stone-700/50 bg-stone-900 p-3 text-sm focus:border-stone-500 focus:outline-none"
                    placeholder="How should members use it?"></textarea>
            {/if}
            <p class="text-xs text-stone-400">Supports **bold**, *italics* and lists. Links, images and HTML are disabled.</p>
        </div>
        <div class="flex flex-wrap justify-end gap-2">
            <Button onclick={() => sidebar.close()} variant="ghost">Cancel</Button>
            <Button type="submit" variant="success" class="gap-2" disabled={!ready || saving}>
                <TablerSend class="size-4" />{saving ? "Saving…" : initial ? "Save changes" : "Publish"}
            </Button>
        </div>
    </form>
</Sidebar>
