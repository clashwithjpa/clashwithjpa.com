<script lang="ts">
    import Badge from "#lib/components/ui/Badge.svelte";
    import Button from "#lib/components/ui/Button.svelte";
    import ConfirmationDialog from "#lib/components/ui/ConfirmationDialog.svelte";
    import Dialog from "#lib/components/ui/Dialog.svelte";
    import Select from "#lib/components/ui/Select.svelte";
    import Seo from "#lib/components/ui/Seo.svelte";
    import Tabs from "#lib/components/ui/Tabs.svelte";
    import TownHall from "#lib/components/ui/TownHall.svelte";
    import { toast } from "#lib/toast.js";
    import { errorMessage, formatRelativeTime } from "#lib/utils.js";
    import { PUBLIC_SERVER_URL } from "$app/env/public";
    import {
        deleteCommunityPost,
        getCommunityPosts,
        getCommunityReview,
        moderateCommunityPost,
        reportCommunityPost,
        setCommunityLike,
        setCommunityPin,
        type GetCommunityPostsQuery,
    } from "@repo/clashofclans-client";
    import { onDestroy, untrack } from "svelte";
    import TablerCheck from "~icons/tabler/check";
    import TablerChevronDown from "~icons/tabler/chevron-down";
    import TablerCopy from "~icons/tabler/copy";
    import TablerExternalLink from "~icons/tabler/external-link";
    import TablerHeart from "~icons/tabler/heart";
    import TablerHeartFilled from "~icons/tabler/heart-filled";
    import TablerMessageCircle from "~icons/tabler/message-circle";
    import TablerNotes from "~icons/tabler/notes";
    import TablerPhotoOff from "~icons/tabler/photo-off";
    import TablerPin from "~icons/tabler/pin";
    import TablerPlus from "~icons/tabler/plus";
    import TablerSearch from "~icons/tabler/search";
    import TablerShieldCheck from "~icons/tabler/shield-check";
    import TablerUsersGroup from "~icons/tabler/users-group";
    import TablerX from "~icons/tabler/x";
    import TablerZoomIn from "~icons/tabler/zoom-in";
    import type { PageProps } from "./$types";
    import ArmyPreview from "./ArmyPreview.svelte";
    import BasePhotoViewer from "./BasePhotoViewer.svelte";
    import Comments from "./Comments.svelte";
    import { halls, reportReasons, type Post } from "./community";
    import Editor from "./Editor.svelte";
    import Notes from "./Notes.svelte";
    import PostActions from "./PostActions.svelte";

    let { data }: PageProps = $props();
    type Tab = Post["kind"] | "review";
    let tab = $state<Tab>("army");
    let comments: Comments;
    let reviewType = $state<"posts" | "comments">("posts");
    const commentReview = $derived(tab === "review" && reviewType === "comments");
    let sort = $state<"newest" | "liked">("newest");
    let liking = $state<Record<number, boolean>>({});
    let mine = $state(false);
    let hall = $state("");
    let layoutType = $state<"" | "WB" | "HV">("");
    let search = $state("");
    let failedImages = $state<Record<number, number>>({});
    let term = $state("");
    let copied = $state<number>();
    let copyTimer: ReturnType<typeof setTimeout>;
    onDestroy(() => clearTimeout(copyTimer));
    const filtered = $derived(!!(mine || hall || term || (tab === "base" && layoutType)));
    $effect(() => {
        const text = search.trim();
        if (!text) {
            term = "";
            return;
        }
        const timer = setTimeout(() => (term = text), 250);
        return () => clearTimeout(timer);
    });
    function clearFilters() {
        mine = false;
        hall = "";
        layoutType = "";
        search = term = "";
    }
    let posts = $state<Post[]>([]);
    let cursor = $state<string | null>(null);
    let loading = $state(false);
    let issue = $state("");
    let editor: Editor;
    let reporting = $state<Post | null>(null);
    let reason = $state("broken_link");
    let hiding = $state<Post | null>(null);
    let hideOpen = $state(false);
    let deleting = $state<Post | null>(null);
    let reportOpen = $state(false);
    let deleteOpen = $state(false);
    let viewer: BasePhotoViewer;
    let busy = $state(false);
    let request = 0;
    const tabs = $derived<{ key: Tab; label: string }[]>([
        { key: "army", label: "Armies" },
        { key: "base", label: "Bases" },
        ...(data.canReview ? [{ key: "review" as const, label: "Review" }] : []),
    ]);
    const filters = $derived<GetCommunityPostsQuery>(
        tab === "review"
            ? {}
            : {
                  kind: tab,
                  sort,
                  search: term || undefined,
                  layoutType: tab === "base" && layoutType ? layoutType : undefined,
                  townHall: hall ? Number(hall) : undefined,
                  mine: mine ? "true" : undefined,
              },
    );
    $effect(() => {
        const query = filters;
        const reviewing = tab === "review";
        if (commentReview) {
            request++;
            return;
        }
        untrack(() => void loadPosts(query, reviewing));
    });
    async function loadPosts(query = filters, reviewing = tab === "review", after?: string) {
        const token = ++request;
        loading = true;
        issue = "";
        if (!after) {
            posts = [];
            cursor = null;
        }
        try {
            const options = { query: { ...query, cursor: after } };
            const response = reviewing ? await getCommunityReview(options) : await getCommunityPosts(options);
            if (token !== request) return;
            if (!response.data) throw new Error(errorMessage(response.error) ?? "Unable to load posts.");
            const result = response.data.data;
            const loaded = new Set(posts.map((p) => p.id));
            posts = after ? [...posts, ...result.posts.filter((p) => !loaded.has(p.id))] : result.posts;
            cursor = result.cursor;
        } catch (e) {
            if (token === request) issue = errorMessage(e) ?? "Unable to load posts.";
        } finally {
            if (token === request) loading = false;
        }
    }
    function saved(kind: Post["kind"]) {
        if (tab === kind && !filtered && sort === "newest") void loadPosts();
        sort = "newest";
        tab = kind;
        clearFilters();
    }
    function updateCount(id: number, count: number) {
        const post = posts.find((p) => p.id === id);
        if (post) post.commentCount = count;
    }
    async function like(post: Post) {
        if (liking[post.id]) return;
        liking[post.id] = true;
        const { liked, likeCount } = post;
        post.liked = !liked;
        post.likeCount += liked ? -1 : 1;
        try {
            const result = await setCommunityLike({ path: { id: post.id }, body: { liked: !liked } });
            if (!result.data) throw new Error(errorMessage(result.error) ?? "Unable to update like.");
            const current = posts.find((p) => p.id === post.id);
            if (current) Object.assign(current, result.data.data);
        } catch (e) {
            Object.assign(post, { liked, likeCount });
            toast.error(errorMessage(e) ?? "Could not update like.");
        } finally {
            delete liking[post.id];
        }
    }
    async function pin(post: Post) {
        if (busy) return;
        busy = true;
        try {
            const result = await setCommunityPin({
                path: { id: post.id },
                body: { pinned: !post.pinnedAt, expectedPinnedAt: post.pinnedAt, revision: post.revision },
            });
            if (!result.data) throw new Error(errorMessage(result.error) ?? "Could not update pin.");
            toast.success(post.pinnedAt ? "Post unpinned" : "Post pinned");
            if (!commentReview) await loadPosts();
        } catch (e) {
            toast.error(errorMessage(e) ?? "Could not update pin.");
        } finally {
            busy = false;
        }
    }
    async function copy(post: Post) {
        try {
            await navigator.clipboard.writeText(post.link);
            clearTimeout(copyTimer);
            copied = post.id;
            copyTimer = setTimeout(() => (copied = undefined), 2000);
        } catch {
            toast.error("Could not copy the link. Use the Open in Clash button to copy its address.");
        }
    }
    async function act(post: Post, action: "hide" | "restore" | "resolve" | "delete" | "report") {
        if (busy) return;
        busy = true;
        const path = { id: post.id };
        const revision = post.revision;
        try {
            const result =
                action === "report"
                    ? await reportCommunityPost({ path, body: { revision, reason: reason as keyof typeof reportReasons } })
                    : action === "delete"
                      ? await deleteCommunityPost({ path, query: { revision } })
                      : await moderateCommunityPost({ path, body: { action, revision } });
            if (!result.data) throw new Error(errorMessage(result.error) ?? "Unable to update post.");
            toast.success(
                { report: "Report submitted", delete: "Post deleted", resolve: "Reports resolved", hide: "Post hidden", restore: "Post restored" }[
                    action
                ],
            );
            if (action === "delete" || action === "hide") comments.close(post.id);
            if (action !== "report" && !commentReview) await loadPosts();
        } catch (e) {
            toast.error(errorMessage(e) ?? "Could not update post.");
        } finally {
            busy = false;
        }
    }
    const media = (post: Post, size: string) => `${PUBLIC_SERVER_URL}/community/posts/${post.id}/media/${size}?v=${post.revision}`;
</script>

<Seo title="Community" />
<div class="@container flex min-w-0 flex-col gap-5">
    <header class="flex items-center justify-between gap-3">
        <div class="min-w-0">
            <h1 class="text-2xl font-bold tracking-tight @lg:text-3xl">Community</h1>
            <p class="mt-1 hidden text-sm text-stone-400 @lg:block">Find an army or base layout to try in Clash.</p>
        </div>
        <Button variant="success" size="sm" class="shrink-0 gap-1.5 whitespace-nowrap" onclick={() => editor.open()}>
            <TablerPlus class="size-4" />Share a link
        </Button>
    </header>
    <div class="flex flex-wrap items-center justify-between gap-3">
        <Tabs label="Community posts" class="w-full @5xl:w-72" options={tabs} bind:value={tab} />
        {#if tab !== "review"}
            <div class="flex w-full flex-wrap items-center gap-2 @5xl:w-auto @5xl:flex-1 @5xl:justify-end">
                <label
                    class="flex h-10 min-w-0 flex-1 items-center gap-2 rounded-lg border-2 border-stone-700/50 bg-stone-900 px-3 text-stone-400 focus-within:border-stone-500 @5xl:max-w-80"
                >
                    <TablerSearch class="size-4 shrink-0" />
                    <input
                        class="w-full min-w-0 border-0 bg-transparent p-0 text-sm text-stone-100 outline-none placeholder:text-stone-400 focus:ring-0"
                        aria-label="Search by title or author"
                        placeholder={tab === "base" ? "Search bases" : "Search by title or author"}
                        bind:value={search}
                        maxlength="100"
                    />
                    {#if search}<button
                            type="button"
                            aria-label="Clear search"
                            class="cursor-pointer hover:text-stone-100"
                            onclick={() => (search = "")}
                        >
                            <TablerX class="size-4" />
                        </button>{/if}
                </label>
                {#if tab === "base"}
                    <Select
                        class="w-35"
                        triggerClass="gap-1 px-2"
                        options={[
                            { label: "All layouts", value: "" },
                            { label: "War Base", value: "WB" },
                            { label: "Home Village", value: "HV" },
                        ]}
                        bind:value={layoutType}
                    />
                {/if}
                <div class="flex w-full items-center gap-1.5 @2xl:w-auto">
                    <Select
                        class="w-28 flex-1 @2xl:flex-none"
                        triggerClass="gap-1 px-2"
                        options={[
                            { label: "Newest", value: "newest" },
                            { label: "Most liked", value: "liked" },
                        ]}
                        bind:value={sort}
                    />
                    <Select
                        class="w-34 flex-[1.2] @2xl:flex-none"
                        triggerClass="gap-1 px-2"
                        options={[{ label: "All Town Halls", value: "" }, ...halls]}
                        bind:value={hall}
                    />
                    <Button
                        size="sm"
                        class="shrink-0 px-2 whitespace-nowrap"
                        aria-pressed={mine}
                        variant={mine ? "success" : "ghost"}
                        onclick={() => (mine = !mine)}
                    >
                        My posts
                    </Button>
                </div>
            </div>
        {:else}
            <Tabs
                label="Review queue"
                class="w-full @lg:w-56"
                options={[
                    { key: "posts", label: "Posts" },
                    { key: "comments", label: "Comments" },
                ]}
                bind:value={reviewType}
            />
        {/if}
    </div>
    {#if commentReview}
        <Comments review canReview={data.canReview} onCount={updateCount} />
    {:else}
        {#if !posts.length && !issue && !loading}
            <div
                class="flex flex-col items-center gap-3 rounded-lg border-2 border-dashed border-stone-700/50 bg-stone-900/50 px-4 py-14 text-center"
            >
                {#if tab === "review"}<TablerShieldCheck class="size-10 text-stone-500" />
                    <h2 class="text-lg font-semibold">No open reports or hidden posts</h2>
                {:else}
                    <TablerUsersGroup class="size-10 text-stone-500" />
                    <h2 class="text-lg font-semibold">
                        {filtered ? "No matching posts" : tab === "army" ? "Share the first army" : "Share the first base"}
                    </h2>
                    <p class="max-w-sm text-sm text-stone-400">
                        {filtered
                            ? "Try another search or clear the filters."
                            : tab === "army"
                              ? "Paste an army link to preview the troops, spells and hero loadouts."
                              : "Add a layout link and a screenshot of the entire base."}
                    </p>
                    {#if filtered}<Button size="sm" onclick={clearFilters}>Clear filters</Button>
                    {:else}<Button class="gap-2" size="sm" onclick={() => editor.open()}>
                            <TablerPlus class="size-4" />Share {tab === "army" ? "an army" : "a base"}
                        </Button>{/if}
                {/if}
            </div>
        {/if}
        <div class="grid min-w-0 grid-cols-1 items-start gap-4 @[760px]:grid-cols-2 @[1200px]:grid-cols-3 @[1700px]:grid-cols-4">
            {#each posts as post, i (post.id)}
                <article
                    class="stagger-card @container/card flex min-w-0 flex-col gap-3 rounded-xl border-2 {post.pinnedAt
                        ? 'border-amber-600/60'
                        : 'border-stone-700/50'} bg-stone-900 p-4"
                    style="--i:{i % 12}"
                >
                    <header class="flex items-center gap-3">
                        {#if post.townHall}<TownHall level={post.townHall} class="size-11" />{/if}
                        <div class="min-w-0 flex-1">
                            <div class="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs font-medium">
                                {#if post.pinnedAt}<span class="inline-flex items-center gap-1 text-amber-300">
                                        <TablerPin class="size-3.5" />Pinned
                                    </span>{/if}
                                {#if post.townHall}<span class="text-stone-300">TH {post.townHall}</span>{/if}
                                {#if post.kind === "base"}<span class="text-stone-400">
                                        {post.layoutType === "WB" ? "War Base" : "Home Village"}
                                    </span>{/if}
                            </div>
                            <h2 class="font-semibold [overflow-wrap:anywhere] text-stone-50">{post.title}</h2>
                            <p class="truncate text-xs text-stone-400">{post.mine ? "You" : post.author} · {formatRelativeTime(post.createdAt)}</p>
                        </div>
                        {#if post.visibility === "published"}
                            <PostActions
                                {post}
                                canReview={data.canReview}
                                {busy}
                                onAction={(action) => {
                                    if (action === "edit") editor.open(post);
                                    if (action === "pin") void pin(post);
                                    if (action === "delete") {
                                        deleting = post;
                                        deleteOpen = true;
                                    }
                                    if (action === "report") {
                                        reporting = post;
                                        reason = "broken_link";
                                        reportOpen = true;
                                    }
                                    if (action === "hide") {
                                        hiding = post;
                                        hideOpen = true;
                                    }
                                }}
                            />
                        {/if}
                    </header>
                    {#if post.visibility === "hidden"}<Badge content="Hidden" variant="red" class="self-start" />
                    {:else if post.army}<ArmyPreview army={post.army} compact />
                    {:else if post.kind === "base"}
                        <button
                            type="button"
                            class="group relative cursor-zoom-in overflow-hidden rounded-lg bg-stone-950"
                            onclick={() => viewer.open(media(post, "full"), post.title)}
                        >
                            {#if failedImages[post.id] === post.revision}
                                <span class="flex aspect-video w-full flex-col items-center justify-center gap-2 text-sm text-stone-400">
                                    <TablerPhotoOff class="size-7" />Open full image
                                </span>
                            {:else}
                                <img
                                    onerror={() => (failedImages[post.id] = post.revision)}
                                    src={media(post, "thumbnail")}
                                    alt="View {post.title} layout"
                                    class="aspect-video w-full object-contain"
                                    loading="lazy"
                                />
                            {/if}
                            <span class="absolute right-2 bottom-2 rounded-lg bg-black/75 p-2"><TablerZoomIn class="size-4" /></span>
                        </button>
                    {/if}
                    {#if post.notesMarkdown}
                        <details class="group/notes rounded-lg bg-stone-950/50 text-sm">
                            <summary class="flex cursor-pointer list-none items-center gap-2 px-3 py-2 text-stone-300 hover:text-white">
                                <TablerNotes class="size-4" />Notes<TablerChevronDown
                                    class="ml-auto size-4 transition-transform group-open/notes:rotate-180"
                                />
                            </summary>
                            <div class="px-3 pb-3"><Notes text={post.notesMarkdown} /></div>
                        </details>
                    {/if}
                    {#if post.visibility === "published"}
                        <footer class="mt-auto flex flex-wrap items-center gap-1 border-t border-stone-700/50 pt-3">
                            <Button
                                size="sm"
                                variant={null}
                                class="flex cursor-pointer items-center gap-1.5 rounded-lg px-2 py-2 text-sm tabular-nums transition-colors hover:bg-rose-400/10 hover:text-rose-300 {post.liked
                                    ? 'text-rose-300'
                                    : 'text-stone-300'}"
                                disabled={liking[post.id]}
                                aria-label={`${post.liked ? "Unlike" : "Like"} post, ${post.likeCount} likes`}
                                aria-pressed={post.liked}
                                onclick={() => like(post)}
                            >
                                {#if post.liked}<TablerHeartFilled class="size-5" />{:else}<TablerHeart class="size-5" />{/if}{post.likeCount}
                            </Button>
                            <Button
                                size="sm"
                                variant={null}
                                class="flex cursor-pointer items-center gap-1.5 rounded-lg px-2 py-2 text-sm text-stone-300 tabular-nums transition-colors hover:bg-stone-800 hover:text-white"
                                aria-label={`View comments, ${post.commentCount} comments`}
                                onclick={() => comments.open(post)}
                            >
                                <TablerMessageCircle class="size-5" />{post.commentCount}
                            </Button>
                            <div class="ml-auto flex items-center gap-2">
                                <Button
                                    size="sm"
                                    class="gap-1.5 px-2.5"
                                    aria-label={copied === post.id ? "Link copied" : "Copy link"}
                                    title="Copy link"
                                    onclick={() => copy(post)}
                                >
                                    {#if copied === post.id}<TablerCheck class="size-4 text-green-300" />{:else}<TablerCopy class="size-4" />{/if}
                                    <span class="hidden @[390px]/card:inline">{copied === post.id ? "Copied" : "Copy link"}</span>
                                </Button>
                                <Button href={post.link} target="_blank" rel="noopener noreferrer" variant="success" size="sm" class="gap-1.5 px-2.5">
                                    <TablerExternalLink class="size-4" />Open in Clash
                                </Button>
                            </div>
                        </footer>
                    {/if}
                    {#if data.canReview && tab === "review"}
                        {#each post.reports as report, j (j)}
                            <p class="text-sm text-amber-300">
                                {report.count} × {reportReasons[report.reason]}{report.postRevision !== post.revision
                                    ? " · Post changed since report"
                                    : ""}
                            </p>
                        {/each}
                        <div class="flex flex-wrap justify-end gap-2">
                            {#if post.reports.length}
                                <Button size="sm" disabled={busy} onclick={() => act(post, "resolve")}>Resolve reports</Button>
                            {/if}
                            {#if post.visibility === "hidden"}
                                <Button size="sm" disabled={busy} onclick={() => act(post, "restore")}>Restore post</Button>
                            {/if}
                        </div>
                    {/if}
                </article>
            {/each}
            {#if loading}{#each [0, 1, 2] as i (i)}<div class="h-72 skeleton rounded-lg"></div>{/each}{/if}
        </div>
        {#if issue}<div class="flex flex-col items-center gap-3">
                <p role="alert" class="text-sm text-red-300">{issue}</p>
                <Button onclick={() => loadPosts(filters, tab === "review", cursor ?? undefined)}>Retry</Button>
            </div>
        {:else if cursor && !loading}<Button class="self-center" onclick={() => loadPosts(filters, tab === "review", cursor ?? undefined)}>
                Load more
            </Button>{/if}
    {/if}
</div>
<Comments bind:this={comments} canReview={data.canReview} onCount={updateCount} />
<Editor bind:this={editor} onSaved={saved} />
<ConfirmationDialog
    bind:open={hideOpen}
    title="Hide post?"
    description={`Hide “${hiding?.title}” and resolve its open reports? You can restore it from Review.${hiding?.pinnedAt ? " Its pin will be removed." : ""}`}
    confirmText="Hide post"
    onConfirm={() => hiding && void act(hiding, "hide")}
/>
<ConfirmationDialog
    bind:open={deleteOpen}
    title="Delete post?"
    description={`Remove “${deleting?.title}” and all its likes, comments and reports permanently?`}
    confirmText="Delete"
    onConfirm={() => deleting && void act(deleting, "delete")}
/>
<Dialog
    bind:open={reportOpen}
    title="Report post"
    description="Choose a reason for the reviewers."
    confirmText="Send report"
    onConfirm={() => reporting && void act(reporting, "report")}
>
    <select bind:value={reason} aria-label="Reason" class="w-full rounded-lg border border-stone-700 bg-stone-800 p-2 text-sm">
        {#each Object.entries(reportReasons) as [key, label] (key)}{#if key !== "mismatched_image" || reporting?.kind === "base"}<option value={key}>
                    {label}
                </option>{/if}{/each}
    </select>
</Dialog>
<BasePhotoViewer bind:this={viewer} />
