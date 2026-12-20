<script lang="ts">
    import Badge from "#lib/components/ui/Badge.svelte";
    import Button from "#lib/components/ui/Button.svelte";
    import { Sidebar } from "#lib/components/ui/sidebar/index.js";
    import { toast } from "#lib/toast.js";
    import { errorMessage, formatRelativeTime } from "#lib/utils.js";
    import {
        createCommunityComment,
        deleteCommunityComment,
        getCommunityCommentReview,
        getCommunityComments,
        moderateCommunityComment,
        reportCommunityComment,
        updateCommunityComment,
        type GetCommunityCommentsResponse,
    } from "@repo/clashofclans-client";
    import { onMount } from "svelte";
    import TablerEdit from "~icons/tabler/edit";
    import TablerEyeOff from "~icons/tabler/eye-off";
    import TablerFlag from "~icons/tabler/flag";
    import TablerRefresh from "~icons/tabler/refresh";
    import TablerTrash from "~icons/tabler/trash";
    import type { Post } from "./community";
    import Notes from "./Notes.svelte";

    type Comment = GetCommunityCommentsResponse["data"]["comments"][number];
    type Action = "hide" | "restore" | "resolve" | "report" | "delete";
    let { review = false, canReview, onCount }: { review?: boolean; canReview: boolean; onCount: (id: number, count: number) => void } = $props();
    let sidebar = $state<Sidebar>();
    let post = $state<Post>();
    let comments = $state<Comment[]>([]);
    let cursor = $state<number | null>(null);
    let issue = $state("");
    let loading = $state(false);
    let busy = $state(false);
    let draft = $state("");
    let edit = $state("");
    let editing = $state<number>();
    let confirm = $state<{ id: number; action: "hide" | "delete" | "report" }>();
    let request = 0;
    const disabled = $derived(loading || busy);

    onMount(() => {
        if (review) void load();
    });
    export function close(id: number) {
        if (post?.id !== id) return;
        if (sidebar?.isOpenFor("comments-" + id)) sidebar.close();
        request++;
        post = undefined;
        comments = [];
        draft = "";
    }
    export function open(selected: Post) {
        if (post?.id === selected.id && busy) {
            sidebar?.open("comments-" + selected.id);
            return;
        }
        if (post?.id !== selected.id) {
            draft = "";
        }
        post = selected;
        sidebar?.open("comments-" + post.id);
        void load();
    }
    async function load(after?: number) {
        const token = ++request;
        loading = true;
        busy = false;
        issue = "";
        if (!after) {
            editing = undefined;
            confirm = undefined;
            comments = [];
            cursor = null;
        }
        try {
            const query = { cursor: after };
            const result = review ? await getCommunityCommentReview({ query }) : await getCommunityComments({ path: { id: post!.id }, query });
            if (token !== request) return;
            if (!result.data) throw new Error(errorMessage(result.error) ?? "Unable to load comments.");
            comments = [...comments, ...result.data.data.comments];
            cursor = result.data.data.cursor;
        } catch (e) {
            if (token === request) issue = errorMessage(e) ?? "Unable to load comments.";
        } finally {
            if (token === request) loading = false;
        }
    }

    async function save(comment?: Comment) {
        const content = (comment ? edit : draft).trim();
        if (!post || disabled || !content) return;
        const token = request;
        const id = post.id;
        busy = true;
        try {
            const result = comment
                ? await updateCommunityComment({ path: { id, commentId: comment.id }, body: { content, revision: comment.revision } })
                : await createCommunityComment({ path: { id }, body: { content } });
            if (!result.data) throw new Error(errorMessage(result.error) ?? "Use only bold, italics and simple lists in your comment.");
            onCount(id, result.data.data.commentCount);
            if (token !== request) return;
            if (comment) {
                comment.content = content;
                comment.revision++;
                editing = undefined;
            } else {
                draft = "";
                await load();
            }
        } catch (e) {
            toast.error(errorMessage(e) ?? "Could not save comment.");
        } finally {
            if (token === request) busy = false;
        }
    }
    async function act(comment: Comment, action: Action) {
        if (disabled) return;
        const token = request;
        const path = { id: comment.postId, commentId: comment.id };
        const revision = comment.revision;
        busy = true;
        confirm = undefined;
        try {
            if (action === "report") {
                const response = await reportCommunityComment({ path, body: { revision } });
                if (!response.data) throw new Error(errorMessage(response.error) ?? "Could not report comment.");
                toast.success("Report submitted");
                return;
            }
            const response =
                action === "delete"
                    ? await deleteCommunityComment({ path, query: { revision } })
                    : await moderateCommunityComment({ path, body: { revision, action } });
            if (!response.data) throw new Error(errorMessage(response.error) ?? "Could not update comment.");
            onCount(path.id, response.data.data.commentCount);
            if (token !== request) return;
            if (review && action === "hide") {
                comment.visibility = "hidden";
                comment.reportCount = 0;
                comment.revision++;
            } else {
                comments = comments.filter((c) => c.id !== comment.id);
            }
            toast.success({ hide: "Comment hidden", delete: "Comment deleted", restore: "Comment restored", resolve: "Reports resolved" }[action]);
        } catch (e) {
            toast.error(errorMessage(e) ?? "Could not update comment.");
        } finally {
            if (token === request) busy = false;
        }
    }
</script>

{#snippet composer(comment?: Comment)}
    <form
        class="flex flex-col gap-2"
        onsubmit={(e) => {
            e.preventDefault();
            void save(comment);
        }}
    >
        <textarea
            aria-label={comment ? "Edit comment" : "Add a comment"}
            maxlength="1000"
            required
            rows="3"
            disabled={busy}
            placeholder="Add a comment…"
            class="w-full resize-y rounded-lg border border-stone-700 bg-stone-800 p-3 text-sm focus:border-stone-500 focus:outline-none"
            bind:value={
                () => (comment ? edit : draft),
                (v) => {
                    if (comment) edit = v;
                    else draft = v;
                }
            }></textarea>
        <div class="flex flex-wrap items-center justify-between gap-1 text-xs text-stone-400">
            <span>Bold, italics and lists</span>
            <span>{(comment ? edit : draft).length}/1000</span>
        </div>
        <div class="flex justify-end gap-2">
            {#if comment}<Button variant="ghost" size="sm" disabled={busy} onclick={() => (editing = undefined)}>Cancel</Button>{/if}
            <Button size="sm" variant="success" type="submit" disabled={disabled || !(comment ? edit : draft).trim()}>
                {comment ? "Save changes" : "Post comment"}
            </Button>
        </div>
    </form>
{/snippet}

{#snippet list()}
    {#each comments as comment (comment.id)}
        <section
            class={review
                ? "flex min-w-0 flex-col gap-3 rounded-lg border-2 border-stone-700/50 bg-stone-900 p-4"
                : "flex min-w-0 flex-col gap-3 border-t border-stone-700/50 pt-4"}
        >
            {#if review}<h3 class="font-semibold [overflow-wrap:anywhere]">{comment.postTitle}</h3>{/if}
            <div class="flex flex-wrap items-center gap-2">
                <div class="min-w-0 flex-1">
                    <p class="truncate text-sm font-medium">{comment.mine ? "You" : comment.author}</p>
                    <p class="text-xs text-stone-400">{formatRelativeTime(comment.createdAt)}{comment.revision > 1 ? " · Updated" : ""}</p>
                </div>
                {#if !review && editing !== comment.id}
                    {#if comment.mine}
                        <Button
                            size="icon"
                            variant="ghost"
                            aria-label="Edit comment"
                            {disabled}
                            onclick={() => {
                                editing = comment.id;
                                edit = comment.content;
                                confirm = undefined;
                            }}
                        >
                            <TablerEdit />
                        </Button>
                        <Button
                            size="icon"
                            variant="ghost"
                            aria-label="Delete comment"
                            {disabled}
                            onclick={() => (confirm = { id: comment.id, action: "delete" })}
                        >
                            <TablerTrash />
                        </Button>
                    {:else}
                        <Button
                            size="icon"
                            variant="ghost"
                            aria-label="Report comment"
                            {disabled}
                            onclick={() => (confirm = { id: comment.id, action: "report" })}
                        >
                            <TablerFlag />
                        </Button>
                    {/if}
                    {#if canReview}<Button
                            size="icon"
                            variant="ghost"
                            aria-label="Hide comment"
                            {disabled}
                            onclick={() => (confirm = { id: comment.id, action: "hide" })}
                        >
                            <TablerEyeOff />
                        </Button>{/if}
                {/if}
            </div>
            {#if editing === comment.id}{@render composer(comment)}{:else}<Notes text={comment.content} />{/if}
            {#if review}
                {#if comment.visibility === "hidden"}
                    <div class="flex items-center justify-between">
                        <Badge variant="red" content="Hidden" /><Button size="sm" {disabled} onclick={() => act(comment, "restore")}>
                            Restore comment
                        </Button>
                    </div>
                {:else}
                    <p class="text-sm text-amber-300">
                        {comment.reportCount}
                        {comment.reportCount === 1 ? "report" : "reports"}{comment.changedSinceReport ? " · Comment changed since report" : ""}
                    </p>
                    <div class="flex flex-wrap justify-end gap-2">
                        <Button size="sm" {disabled} onclick={() => act(comment, "resolve")}>Resolve reports</Button>
                        <Button size="sm" {disabled} onclick={() => (confirm = { id: comment.id, action: "hide" })}>Hide comment</Button>
                    </div>
                {/if}
            {/if}
            {#if confirm?.id === comment.id}
                {@const action = confirm.action}
                <div class="flex flex-col gap-2 rounded-lg bg-stone-800 p-3 text-sm">
                    <p>
                        {{
                            delete: "Delete this comment permanently?",
                            hide: "Hide this comment and resolve its reports?",
                            report: "Report this comment for spam or inappropriate content?",
                        }[action]}
                    </p>
                    <div class="flex justify-end gap-2">
                        <Button size="sm" {disabled} onclick={() => (confirm = undefined)}>Cancel</Button>
                        <Button size="sm" variant="danger" {disabled} onclick={() => act(comment, action)}>
                            {{ delete: "Delete", hide: "Hide", report: "Send report" }[action]}
                        </Button>
                    </div>
                </div>
            {/if}
        </section>
    {/each}
    {#if loading}<p class="text-sm text-stone-400" role="status">Loading comments…</p>
    {:else if issue}<p role="alert" class="text-sm text-red-300">{issue}</p>
        <Button size="sm" onclick={() => load(cursor ?? undefined)}>Retry</Button>
    {:else if cursor}<Button size="sm" class="self-center" {disabled} onclick={() => load(cursor ?? undefined)}>Load more comments</Button>
    {:else if !comments.length}<p class="py-6 text-center text-sm text-stone-400">
            {review ? "No reported or hidden comments" : "No comments yet"}
        </p>{/if}
{/snippet}
{#if review}
    <div class="flex flex-col gap-4">{@render list()}</div>
{:else}
    <Sidebar bind:this={sidebar}>
        <div class="flex min-w-0 flex-col gap-4">
            <header class="pr-9">
                <div class="flex items-center gap-2">
                    <h2 class="text-2xl font-bold">Comments</h2>
                    <Button size="icon" variant="ghost" aria-label="Refresh comments" {disabled} onclick={() => load()}><TablerRefresh /></Button>
                </div>
                <p class="mt-1 text-sm [overflow-wrap:anywhere] text-stone-400">{post?.title}</p>
            </header>
            {@render composer()}
            {@render list()}
        </div>
    </Sidebar>
{/if}
