<script lang="ts">
    import SidePanel from "#lib/components/shell/SidePanel.svelte";
    import ActionMenu from "#lib/components/ui/ActionMenu.svelte";
    import Button from "#lib/components/ui/Button.svelte";
    import ConfirmationDialog from "#lib/components/ui/ConfirmationDialog.svelte";
    import EmptyState from "#lib/components/ui/EmptyState.svelte";
    import { toast } from "#lib/toast.js";
    import { errorMessage, formatRelativeTime } from "#lib/utils.js";
    import { infiniteScroll } from "#lib/utils/infiniteScroll.js";
    import { MASONRY, masonry } from "#lib/utils/masonry.js";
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
    import SolarChatRoundDots from "~icons/solar/chat-round-dots-bold-duotone";
    import SolarEyeClosed from "~icons/solar/eye-closed-bold-duotone";
    import SolarFlag from "~icons/solar/flag-bold-duotone";
    import SolarPenNewSquare from "~icons/solar/pen-new-square-bold-duotone";
    import SolarRefresh from "~icons/solar/refresh-linear";
    import SolarShieldCheck from "~icons/solar/shield-check-bold-duotone";
    import SolarTrashBinTrash from "~icons/solar/trash-bin-trash-bold-duotone";
    import Author from "./Author.svelte";
    import CommentForm from "./CommentForm.svelte";
    import { postPath, REVIEW_TINT, type Post } from "./community";
    import ManageMember from "./ManageMember.svelte";
    import Notes from "./Notes.svelte";
    import ReviewActions from "./ReviewActions.svelte";
    import ReviewBanner from "./ReviewBanner.svelte";

    type Comment = GetCommunityCommentsResponse["data"]["comments"][number];
    type ConfirmedAction = "hide" | "report" | "delete";
    type Action = ConfirmedAction | "restore" | "resolve";

    const CONFIRM: Record<ConfirmedAction, { title: string; description: string; confirmText: string; tone?: "danger" }> = {
        delete: { title: "Delete comment?", description: "This cannot be undone.", confirmText: "Delete", tone: "danger" },
        hide: {
            title: "Hide comment?",
            description: "Members can't see it anymore and its reports are cleared. You can restore it from Community in the admin panel.",
            confirmText: "Hide",
            tone: "danger",
        },
        report: { title: "Report comment?", description: "Reviewers check it for spam or inappropriate content.", confirmText: "Send report" },
    };
    let {
        review,
        empty = "No comments yet",
        canReview,
        onCount,
        onModerated,
        onManage,
    }: {
        review?: "reported" | "hidden";
        empty?: string;
        canReview: boolean;
        onCount?: (id: number, count: number) => void;
        onModerated?: (action: "hide" | "restore" | "resolve") => void;
        onManage?: (userId: string) => Promise<void> | undefined;
    } = $props();
    let sidebar = $state<SidePanel>();
    let post = $state<Post>();
    let comments = $state<Comment[]>([]);
    let cursor = $state<number | null>(null);
    let issue = $state("");
    let loading = $state(false);
    let busy = $state(false);
    let draft = $state("");
    let editing = $state<number>();
    let confirming = $state<{ comment: Comment; action: ConfirmedAction }>();
    let confirmOpen = $state(false);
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
            comments = [];
            cursor = null;
        }
        try {
            const query = { cursor: after };
            const result = review
                ? await getCommunityCommentReview({ query: { ...query, status: review } })
                : await getCommunityComments({ path: { id: post!.id }, query });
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

    async function save(content: string, comment?: Comment) {
        if (!post || disabled) return "Wait for the comments to finish loading";
        const token = request;
        const id = post.id;
        busy = true;
        try {
            const result = comment
                ? await updateCommunityComment({ path: { id, commentId: comment.id }, body: { content, revision: comment.revision } })
                : await createCommunityComment({ path: { id }, body: { content } });
            if (!result.data) return errorMessage(result.error) ?? "Use only bold, italics and simple lists in your comment.";
            onCount?.(id, result.data.data.commentCount);
            if (token !== request) return;
            if (comment) {
                comment.content = content;
                comment.revision++;
                editing = undefined;
            } else {
                void load();
            }
        } catch (e) {
            return errorMessage(e) ?? "Could not save comment.";
        } finally {
            if (token === request) busy = false;
        }
    }
    async function act(comment: Comment, action: Action) {
        if (disabled) return false;
        const token = request;
        const path = { id: comment.postId, commentId: comment.id };
        const revision = comment.revision;
        const about = `Comment by ${comment.author} on ${comment.postTitle ?? post?.title ?? "a post"}`;
        busy = true;
        try {
            if (action === "report") {
                const response = await reportCommunityComment({ path, body: { revision } });
                if (!response.data) throw new Error(errorMessage(response.error) ?? "Could not report comment.");
                toast.success("Report submitted", { description: about });
                return;
            }
            const response =
                action === "delete"
                    ? await deleteCommunityComment({ path, query: { revision } })
                    : await moderateCommunityComment({ path, body: { revision, action } });
            if (!response.data) throw new Error(errorMessage(response.error) ?? "Could not update comment.");
            onCount?.(path.id, response.data.data.commentCount);
            if (action !== "delete") onModerated?.(action);
            if (token !== request) return;
            comments = comments.filter((c) => c.id !== comment.id);
            toast.success({ hide: "Comment hidden", delete: "Comment deleted", restore: "Comment restored", resolve: "Comment kept" }[action], {
                description: about,
            });
        } catch (e) {
            toast.error(`Couldn't ${{ report: "report", hide: "hide", delete: "delete", restore: "restore", resolve: "keep" }[action]} the comment`, {
                description: errorMessage(e) ?? about,
            });
            return false;
        } finally {
            if (token === request) busy = false;
        }
    }

    function ask(comment: Comment, action: ConfirmedAction) {
        confirming = { comment, action };
        confirmOpen = true;
    }

    function actionsFor(comment: Comment) {
        return [
            ...(comment.mine
                ? [{ value: "edit" as const, label: "Edit", icon: SolarPenNewSquare }]
                : [{ value: "report" as const, label: "Report", icon: SolarFlag }]),
            ...(canReview ? [{ value: "hide" as const, label: "Hide", icon: SolarEyeClosed, tone: "danger" as const }] : []),
            ...(comment.mine ? [{ value: "delete" as const, label: "Delete", icon: SolarTrashBinTrash, tone: "danger" as const }] : []),
        ].map((item) => ({ ...item, disabled }));
    }
</script>

{#snippet skeleton()}
    {#each { length: 3 }, i (i)}
        <div class="flex gap-3 {review ? 'rounded-3xl bg-taupe-900 p-5' : 'py-3'}" aria-hidden="true">
            <div class="size-10 shrink-0 skeleton rounded-full"></div>
            <div class="flex flex-1 flex-col gap-2.5 pt-1">
                <div class="h-3.5 w-28 skeleton"></div>
                <div class="h-3 w-16 skeleton"></div>
                <div class="h-3.5 w-4/5 skeleton"></div>
            </div>
        </div>
    {/each}
{/snippet}

{#snippet list()}
    {#each comments as comment, i (comment.id)}
        <article class={["stagger-card flex min-w-0 flex-col gap-4", review ? ["rounded-3xl p-5", REVIEW_TINT[review]] : "py-3"]} style:--i={i % 20}>
            {#if review}
                <ReviewBanner
                    hidden={review === "hidden"}
                    changedAt={comment.updatedAt}
                    reports={comment.reportCount}
                    edited={comment.changedSinceReport}
                />
            {/if}
            <Author by={comment} edited={comment.revision > 1}>
                {#snippet actions()}
                    {#if !review && editing !== comment.id}
                        <ActionMenu
                            label="Comment actions"
                            class="-mr-2 lg:mr-0"
                            items={actionsFor(comment)}
                            onSelect={(action) => (action === "edit" ? (editing = comment.id) : ask(comment, action))}
                        />
                    {/if}
                {/snippet}
                {#if editing === comment.id}
                    <CommentForm
                        editing
                        draft={comment.content}
                        onSubmit={(content) => save(content, comment)}
                        onCancel={() => (editing = undefined)}
                    />
                {:else}
                    <Notes text={comment.content} gifs />
                {/if}
            </Author>
            {#if review}
                <p class="flex min-w-0 items-center gap-1.5 text-xs text-taupe-400">
                    <SolarChatRoundDots class="size-4 shrink-0" />
                    <span class="truncate">
                        On <a
                            href={postPath(comment.postId)}
                            class="rounded-md text-taupe-200 underline decoration-taupe-500 underline-offset-2 transition-colors duration-200 outline-none hover:text-taupe-50 hover:decoration-taupe-200 focus-visible:ring-2 focus-visible:ring-taupe-400/70"
                        >
                            {comment.postTitle}
                        </a>
                    </span>
                </p>
                <ReviewActions
                    hidden={review === "hidden"}
                    noun="comment"
                    {disabled}
                    onKeep={() => act(comment, "resolve")}
                    onHide={() => ask(comment, "hide")}
                    onRestore={() => act(comment, "restore")}
                >
                    {#if onManage && comment.authorId}
                        {const id = $derived(comment.authorId)}
                        <ManageMember name={comment.author} onOpen={async () => onManage(id)} />
                    {/if}
                </ReviewActions>
            {/if}
        </article>
    {/each}
{/snippet}

{#snippet status()}
    {#if issue}
        <div class="flex flex-col items-center gap-3 py-6 text-center" role="alert">
            <p class="text-sm text-taupe-400">{issue}</p>
            <Button size="sm" onclick={() => load(cursor ?? undefined)}><SolarRefresh class="size-4" />Try again</Button>
        </div>
    {:else if cursor && !disabled}
        <div {@attach infiniteScroll(() => load(cursor ?? undefined))}></div>
    {:else if !comments.length && !loading}
        {const EmptyIcon = $derived(review ? SolarShieldCheck : SolarChatRoundDots)}
        <EmptyState
            compact={!review}
            icon={EmptyIcon}
            tone={review ? "green" : "ghost"}
            title={empty}
            text={review ? undefined : "Write the first one."}
        />
    {/if}
{/snippet}

{#if review}
    <div class="flex flex-col gap-4">
        <div {@attach masonry} class={MASONRY} aria-busy={loading}>
            {@render list()}
            {#if loading}{@render skeleton()}{/if}
        </div>
        {@render status()}
    </div>
{:else}
    <SidePanel bind:this={sidebar} title="Comments" description={post?.title}>
        <div class="flex min-w-0 flex-col gap-4">
            {#key post?.id}
                <CommentForm bind:draft disabled={loading} onSubmit={(content) => save(content)} />
            {/key}
            <div class="flex flex-col" aria-busy={loading}>
                <div class="flex items-center justify-between gap-2 pb-1">
                    <h3 class="text-sm font-semibold text-taupe-100">
                        {post?.commentCount ?? 0}
                        {post?.commentCount === 1 ? "comment" : "comments"}
                    </h3>
                    <Button size="icon" variant="ghost" tooltip="Refresh" tooltipPlacement="left" {disabled} onclick={() => load()}>
                        <SolarRefresh />
                    </Button>
                </div>
                {@render list()}
                {#if loading}{@render skeleton()}{/if}
                {@render status()}
            </div>
        </div>
    </SidePanel>
{/if}

{#if confirming}
    <ConfirmationDialog
        bind:open={confirmOpen}
        {...CONFIRM[confirming.action]}
        onConfirm={() => confirming && act(confirming.comment, confirming.action)}
    />
{/if}
