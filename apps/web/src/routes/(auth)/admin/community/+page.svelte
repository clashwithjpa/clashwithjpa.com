<script lang="ts">
    import Button from "#lib/components/ui/Button.svelte";
    import ConfirmationDialog from "#lib/components/ui/ConfirmationDialog.svelte";
    import EmptyState from "#lib/components/ui/EmptyState.svelte";
    import PageHeader from "#lib/components/ui/PageHeader.svelte";
    import Seo from "#lib/components/ui/Seo.svelte";
    import UserPanel from "#lib/components/UserPanel.svelte";
    import { toast } from "#lib/toast.js";
    import { errorMessage } from "#lib/utils.js";
    import { infiniteScroll } from "#lib/utils/infiniteScroll.js";
    import { MASONRY, masonry } from "#lib/utils/masonry.js";
    import { getCommunityReview, getCommunityReviewCounts, moderateCommunityPost } from "@repo/clashofclans-client";
    import { onMount } from "svelte";
    import SolarArrowRight from "~icons/solar/arrow-right-linear";
    import SolarRefresh from "~icons/solar/refresh-linear";
    import SolarShieldCheck from "~icons/solar/shield-check-bold-duotone";
    import SolarSquareArrowRightUp from "~icons/solar/square-arrow-right-up-linear";
    import BasePhotoViewer from "../../dashboard/community/BasePhotoViewer.svelte";
    import Comments from "../../dashboard/community/Comments.svelte";
    import { postPath, REVIEW_TINT, type Post } from "../../dashboard/community/community";
    import ManageMember from "../../dashboard/community/ManageMember.svelte";
    import PostCard from "../../dashboard/community/PostCard.svelte";
    import PostCardSkeleton from "../../dashboard/community/PostCardSkeleton.svelte";
    import ReviewActions from "../../dashboard/community/ReviewActions.svelte";
    import ReviewBanner from "../../dashboard/community/ReviewBanner.svelte";
    import ReviewTiles from "./ReviewTiles.svelte";
    import { VIEWS, type Counts, type View } from "./views";

    type Action = "hide" | "restore" | "resolve";

    const DONE: Record<Action, string> = { hide: "Post hidden", restore: "Post restored", resolve: "Post kept" };
    const FAILED: Record<Action, string> = { hide: "hide", restore: "restore", resolve: "keep" };

    let { data } = $props();
    let userPanel = $state<UserPanel>();
    let reloads = $state(0);
    let view = $state.raw<View>(VIEWS[0]);
    let counts = $state<Counts>();
    let posts = $state<Post[]>([]);
    let cursor = $state<string | null>(null);
    let loading = $state(true);
    let issue = $state("");
    let busy = $state(false);
    let hiding = $state<Post | null>(null);
    let hideOpen = $state(false);
    let viewer: BasePhotoViewer;
    let request = 0;

    async function load(after?: string) {
        const token = ++request;
        loading = true;
        issue = "";
        try {
            const response = await getCommunityReview({ query: { status: view.status, cursor: after } });
            if (token !== request) return;
            if (!response.data) throw new Error(errorMessage(response.error) ?? "Couldn't load the posts.");
            const known = new Set(posts.map((post) => post.id));
            posts = [...posts, ...response.data.data.posts.filter((post) => !known.has(post.id))];
            cursor = response.data.data.cursor;
        } catch (e) {
            if (token === request) issue = errorMessage(e) ?? "Couldn't load the posts.";
        } finally {
            if (token === request) loading = false;
        }
    }

    function show(next: View, force = false) {
        if (next.key === view.key && !force) return;
        view = next;
        request++;
        posts = [];
        cursor = null;
        if (next.kind === "posts") void load();
    }

    async function loadCounts() {
        const response = await getCommunityReviewCounts().catch(() => undefined);
        counts = response?.data?.data;
        return counts;
    }

    onMount(() => {
        void load();
        void loadCounts().then((loaded) => {
            const first = VIEWS.find((option) => loaded?.[option.kind][option.status]);
            if (first && view === VIEWS[0]) show(first);
        });
    });

    function memberRemoved() {
        reloads++;
        show(view, true);
        void loadCounts();
    }

    function moved(kind: View["kind"], action: Action) {
        if (!counts) return;
        if (action === "restore") counts[kind].hidden--;
        else counts[kind].reported--;
        if (action === "hide") counts[kind].hidden++;
        if (kind === "posts" && action !== "resolve") void loadCounts();
    }

    async function act(post: Post, action: Action) {
        if (busy) return false;
        busy = true;
        try {
            const response = await moderateCommunityPost({ path: { id: post.id }, body: { action, revision: post.revision } });
            if (!response.data) throw new Error(errorMessage(response.error) ?? "Couldn't update the post.");
            posts = posts.filter((other) => other.id !== post.id);
            moved("posts", action);
            toast.success(DONE[action], { description: `${post.title} by ${post.author}` });
        } catch (e) {
            toast.error(`Couldn't ${FAILED[action]} ${post.title}`, { description: errorMessage(e) });
            return false;
        } finally {
            busy = false;
        }
    }

    function reasonsOf(post: Post) {
        const reasons: Partial<Record<Post["reports"][number]["reason"], number>> = {};
        for (const { reason, count } of post.reports) reasons[reason] = (reasons[reason] ?? 0) + count;
        return reasons;
    }
</script>

<Seo title="Community" description="Review reported posts and comments" />

<div class="@container flex min-w-0 flex-col gap-4">
    <PageHeader title="Community" subtitle="Posts and comments that were reported or hidden." />
    <ReviewTiles {counts} {view} onSelect={show} />

    {#if view.kind === "comments"}
        {#key `${view.key}-${reloads}`}
            <Comments
                review={view.status}
                empty={view.empty}
                canReview
                onModerated={(action) => moved("comments", action)}
                onManage={data.canManage ? (id) => userPanel?.open(id) : undefined}
            />
        {/key}
    {:else}
        {#if !posts.length && !issue && !loading && !cursor}
            <EmptyState icon={SolarShieldCheck} tone="green" title={view.empty} />
        {/if}
        <div {@attach masonry} class={MASONRY} aria-busy={loading}>
            {#each posts as post, i (post.id)}
                {const hidden = $derived(post.visibility === "hidden")}
                <PostCard {post} index={i} class={REVIEW_TINT[hidden ? "hidden" : "reported"]} onView={() => viewer.open(post)}>
                    {#snippet banner()}
                        <ReviewBanner
                            {hidden}
                            changedAt={post.updatedAt}
                            reports={post.reports.reduce((sum, report) => sum + report.count, 0)}
                            reasons={reasonsOf(post)}
                            edited={post.reports.some((report) => report.postRevision !== post.revision)}
                        />
                    {/snippet}
                    <ReviewActions
                        {hidden}
                        noun="post"
                        disabled={busy}
                        onKeep={() => act(post, "resolve")}
                        onHide={() => {
                            hiding = post;
                            hideOpen = true;
                        }}
                        onRestore={() => act(post, "restore")}
                    >
                        {#if data.canManage && post.authorId}
                            {const id = $derived(post.authorId)}
                            <ManageMember compact name={post.author} onOpen={async () => userPanel?.open(id)} />
                        {/if}
                        {#if !hidden}
                            <Button href={postPath(post.id)} size="sm" class="@max-[439px]:px-2" tooltip="View it in Community">
                                <SolarArrowRight class="size-4" />
                                <span class="@max-[439px]:sr-only">View<span class="@max-[559px]:sr-only">&nbsp;post</span></span>
                            </Button>
                        {/if}
                        <Button
                            href={post.link}
                            target="_blank"
                            rel="noopener noreferrer"
                            size="sm"
                            class="@max-[439px]:px-2"
                            tooltip="Open in Clash"
                        >
                            <SolarSquareArrowRightUp class="size-4" />
                            <span class="@max-[439px]:sr-only">Open<span class="@max-[559px]:sr-only">&nbsp;in Clash</span></span>
                        </Button>
                    </ReviewActions>
                </PostCard>
            {/each}
            {#if loading}{#each { length: 3 }, i (i)}<PostCardSkeleton />{/each}{/if}
        </div>
        {#if issue}
            <div class="flex flex-col items-center gap-4 py-8 text-center" role="alert">
                <p class="text-sm text-taupe-400">{issue}</p>
                <Button onclick={() => load(cursor ?? undefined)}><SolarRefresh class="size-4.5" />Try again</Button>
            </div>
        {:else if cursor && !loading}
            <div {@attach infiniteScroll(() => load(cursor ?? undefined))}></div>
        {/if}
    {/if}
</div>

<ConfirmationDialog
    bind:open={hideOpen}
    title="Hide post?"
    description={`Members can't see "${hiding?.title}" anymore and its reports are cleared.${hiding?.pinnedAt ? " It also loses its pin." : ""} You can restore it from Hidden posts.`}
    confirmText="Hide post"
    tone="danger"
    onConfirm={() => hiding && act(hiding, "hide")}
/>
<BasePhotoViewer bind:this={viewer} />
<UserPanel bind:this={userPanel} onChanged={(change) => change === "removed" && memberRemoved()} />
