<script lang="ts">
    import Button from "#lib/components/ui/Button.svelte";
    import ConfirmationDialog from "#lib/components/ui/ConfirmationDialog.svelte";
    import Dialog from "#lib/components/ui/Dialog.svelte";
    import EmptyState from "#lib/components/ui/EmptyState.svelte";
    import Input from "#lib/components/ui/Input.svelte";
    import PageHeader from "#lib/components/ui/PageHeader.svelte";
    import Select from "#lib/components/ui/Select.svelte";
    import Seo from "#lib/components/ui/Seo.svelte";
    import Spinner from "#lib/components/ui/Spinner.svelte";
    import Tabs from "#lib/components/ui/Tabs.svelte";
    import { TONE, TONE_HOVER, TONE_TEXT } from "#lib/components/ui/tones.js";
    import { toast } from "#lib/toast.js";
    import { errorMessage } from "#lib/utils.js";
    import { infiniteScroll, scrollParent } from "#lib/utils/infiniteScroll.js";
    import { MASONRY, masonry } from "#lib/utils/masonry.js";
    import { spotlight } from "#lib/utils/spotlight.js";
    import { replaceState } from "$app/navigation";
    import {
        deleteCommunityPost,
        getCommunityPosts,
        getNewerCommunityPosts,
        moderateCommunityPost,
        reportCommunityPost,
        setCommunityLike,
        setCommunityPin,
        type GetCommunityPostsQuery,
    } from "@repo/clashofclans-client";
    import { onMount, untrack } from "svelte";
    import { fly } from "svelte/transition";
    import SolarAdd from "~icons/solar/add-linear";
    import SolarArrowUp from "~icons/solar/arrow-up-linear";
    import SolarChatRoundDots from "~icons/solar/chat-round-dots-bold-duotone";
    import SolarHeartFilled from "~icons/solar/heart-bold";
    import SolarHeart from "~icons/solar/heart-linear";
    import SolarHomeSmile from "~icons/solar/home-smile-bold-duotone";
    import SolarRefresh from "~icons/solar/refresh-linear";
    import SolarShieldStar from "~icons/solar/shield-star-bold-duotone";
    import SolarSquareArrowRightUp from "~icons/solar/square-arrow-right-up-linear";
    import SolarUsersGroupTwoRounded from "~icons/solar/users-group-two-rounded-bold-duotone";
    import type { PageProps } from "./$types";
    import BasePhotoViewer from "./BasePhotoViewer.svelte";
    import Comments from "./Comments.svelte";
    import { halls, postPath, reportReasons, type Post } from "./community";
    import Editor from "./Editor.svelte";
    import PostActions, { type PostAction } from "./PostActions.svelte";
    import PostCard from "./PostCard.svelte";
    import PostCardSkeleton from "./PostCardSkeleton.svelte";

    let { data }: PageProps = $props();
    let tab = $state<Post["kind"]>(untrack(() => data.jump?.kind ?? "army"));
    let comments: Comments;
    let sort = $state<"newest" | "liked">("newest");
    let liking = $state<Record<number, boolean>>({});
    let mine = $state(false);
    let hall = $state("");
    let layoutType = $state<"" | "WB" | "HV">("");
    let search = $state("");
    let term = $state("");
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
    const jump = untrack(() => data.jump);
    let posts = $state<Post[]>(jump?.posts ?? []);
    let cursor = $state<string | null>(jump?.cursor ?? null);
    let newer = $state<string | null>(jump?.newer ?? null);
    let climb = $state<"waiting" | "ready" | "loading" | "failed">("waiting");
    let addedAbove = $state(0);
    let linkOpen = !!jump;
    let page = $state<HTMLElement>();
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
    const filters = $derived<GetCommunityPostsQuery>({
        kind: tab,
        sort,
        search: term || undefined,
        layoutType: tab === "base" && layoutType ? layoutType : undefined,
        townHall: hall ? Number(hall) : undefined,
        mine: mine ? "true" : undefined,
    });
    let ready = !!jump;
    $effect(() => {
        const query = filters;
        if (ready) ready = false;
        else untrack(() => void loadPosts(query));
    });
    onMount(() => {
        if ("linkIssue" in data) toast.error("Couldn't open that post", { description: data.linkIssue });
        if (!jump) return;
        // The layout scrolls a new page to the top first.
        const frame = requestAnimationFrame(() => {
            const card = document.getElementById(`post-${jump.id}`);
            if (card) spotlight(card, () => (climb = "ready"));
        });
        return () => cancelAnimationFrame(frame);
    });
    async function loadPosts(query = filters, after?: string) {
        const token = after ? request : ++request;
        loading = true;
        issue = "";
        if (!after) {
            posts = [];
            cursor = newer = null;
            addedAbove = 0;
            if (linkOpen) replaceState(location.pathname, {});
            linkOpen = false;
        }
        try {
            const response = await getCommunityPosts({ query: { ...query, cursor: after } });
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
    async function loadNewer() {
        if (!newer) return;
        const token = request;
        climb = "loading";
        try {
            const response = await getNewerCommunityPosts({ query: { kind: tab, cursor: newer } });
            if (token !== request) return;
            if (!response.data) throw new Error(errorMessage(response.error) ?? "Unable to load posts.");
            const loaded = new Set(posts.map((p) => p.id));
            const added = response.data.data.posts.filter((p) => !loaded.has(p.id));
            addedAbove += added.length;
            posts = [...added, ...posts];
            newer = response.data.data.newer;
            climb = "ready";
        } catch (e) {
            if (token !== request) return;
            climb = "failed";
            toast.error("Couldn't load newer posts", { description: errorMessage(e) });
        }
    }
    function backToNewest() {
        void loadPosts();
        if (page) scrollParent(page)?.scrollTo({ top: 0, behavior: "instant" });
    }
    $effect(() => {
        if (!data.jump && linkOpen) untrack(backToNewest);
    });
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
            toast.error(`Couldn't ${liked ? "unlike" : "like"} ${post.title}`, { description: errorMessage(e) });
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
            toast.success(post.pinnedAt ? "Post unpinned" : "Post pinned", { description: `${post.title} by ${post.author}` });
            await loadPosts();
        } catch (e) {
            toast.error(`Couldn't ${post.pinnedAt ? "unpin" : "pin"} ${post.title}`, { description: errorMessage(e) });
        } finally {
            busy = false;
        }
    }
    async function copy(post: Post, link: string, label: string) {
        try {
            await navigator.clipboard.writeText(link);
            toast.success(`${label} copied`, { description: post.title });
        } catch {
            toast.error(`Couldn't copy the link to ${post.title}`, { description: "Your browser blocked access to the clipboard" });
        }
    }
    async function act(post: Post, action: "hide" | "delete" | "report") {
        if (busy) return false;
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
            toast.success({ report: "Report submitted", delete: "Post deleted", hide: "Post hidden" }[action], {
                description:
                    action === "report"
                        ? `${post.title} · ${reportReasons[reason as keyof typeof reportReasons]}`
                        : `${post.title} by ${post.author}`,
            });
            if (action === "delete" || action === "hide") comments.close(post.id);
            if (action !== "report") await loadPosts();
        } catch (e) {
            toast.error(`Couldn't ${action} ${post.title}`, {
                description: errorMessage(e),
            });
            return false;
        } finally {
            busy = false;
        }
    }
    function onAction(post: Post, action: PostAction) {
        if (action === "share") void copy(post, location.origin + postPath(post.id), "Post link");
        if (action === "copy") void copy(post, post.link, "Clash link");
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
    }
    const filterOn = `${TONE.blue} ${TONE_HOVER.blue} [&_button]:text-inherit [&_input]:text-inherit`;
</script>

<Seo title="Community" />

<div bind:this={page} class="@container flex min-w-0 flex-col gap-4">
    <PageHeader inline title="Community" subtitle="Find an army or base layout to try in Clash.">
        {#snippet actions()}
            <Button variant="success" onclick={() => editor.open()}><SolarAdd class="size-5" />Share a link</Button>
        {/snippet}
    </PageHeader>

    <div class="flex flex-col gap-2 @5xl:flex-row @5xl:items-center">
        <Tabs
            label="Community posts"
            class="@5xl:w-auto @5xl:min-w-60"
            options={[
                { key: "army", label: "Armies", icon: SolarShieldStar },
                { key: "base", label: "Bases", icon: SolarHomeSmile },
            ]}
            bind:value={tab}
        />
        <Input
            type="search"
            bind:value={search}
            maxlength={100}
            class="@5xl:ml-auto @5xl:max-w-72"
            aria-label="Search by title or author"
            placeholder="Search by title or author"
        />
        <div class="flex flex-wrap items-center gap-2 @5xl:flex-nowrap">
            {#if tab === "base"}
                <Select
                    class="w-auto min-w-32 flex-1 @5xl:w-36 @5xl:flex-none"
                    aria-label="Layout"
                    triggerClass={layoutType ? filterOn : ""}
                    options={[
                        { label: "All layouts", value: "" },
                        { label: "War Base", value: "WB" },
                        { label: "Home Village", value: "HV" },
                    ]}
                    bind:value={layoutType}
                />
            {/if}
            <Select
                class="w-auto min-w-28 flex-1 @5xl:w-36 @5xl:flex-none"
                aria-label="Town Hall"
                triggerClass={hall ? filterOn : ""}
                options={[{ label: "All levels", value: "" }, ...halls]}
                bind:value={hall}
            />
            <Select
                class="w-auto min-w-28 flex-1 @5xl:w-34 @5xl:flex-none"
                aria-label="Sort by"
                options={[
                    { label: "Newest", value: "newest" },
                    { label: "Most liked", value: "liked" },
                ]}
                bind:value={sort}
            />
            <Button aria-pressed={mine} class={mine ? `${TONE.blue} ${TONE_HOVER.blue}` : ""} onclick={() => (mine = !mine)}>My posts</Button>
        </div>
    </div>

    {#if !posts.length && !issue && !loading}
        {#if filtered}
            <EmptyState icon={SolarUsersGroupTwoRounded} title="No matching posts" text="Try another search or clear the filters.">
                <Button onclick={clearFilters}>Clear filters</Button>
            </EmptyState>
        {:else}
            <EmptyState
                icon={SolarUsersGroupTwoRounded}
                title={tab === "army" ? "Share the first army" : "Share the first base"}
                text={tab === "army"
                    ? "Paste an army link to preview the troops, spells and hero loadouts."
                    : "Add a layout link and a screenshot of the entire base."}
            />
        {/if}
    {/if}
    <div class="relative">
        {#if newer}
            {#if climb === "ready"}<div {@attach infiniteScroll(loadNewer)} class="absolute top-0"></div>{/if}
            <div class="pointer-events-none sticky top-4 z-10 flex h-0 justify-center" transition:fly={{ y: -16, duration: 200 }}>
                <Button size="sm" class="pointer-events-auto bg-taupe-700 shadow-lg shadow-black/40" onclick={backToNewest}>
                    {#if climb === "loading"}<Spinner class="size-4" />{:else}<SolarArrowUp class="size-4" />{/if}Back to newest
                </Button>
            </div>
        {/if}
        <div {@attach masonry} class={MASONRY} aria-busy={loading} data-more-above={newer ? "" : undefined}>
            {#each posts as post, i (post.id)}
                <PostCard {post} index={Math.abs(i - addedAbove)} onView={() => viewer.open(post)}>
                    {#snippet menu()}
                        <PostActions {post} canReview={data.canReview} {busy} onAction={(action) => onAction(post, action)} />
                    {/snippet}
                    <footer class="flex items-center gap-1">
                        <Button
                            size="sm"
                            variant="ghost"
                            class="px-2.5 text-sm tabular-nums {post.liked ? TONE_TEXT.red : ''}"
                            aria-label={`${post.liked ? "Unlike" : "Like"} post, ${post.likeCount} likes`}
                            aria-pressed={post.liked}
                            onclick={() => like(post)}
                        >
                            {#if post.liked}<SolarHeartFilled
                                    class={["size-5", liking[post.id] && "animate-in duration-300 ease-smooth zoom-in-50"]}
                                />{:else}<SolarHeart class="size-5" />{/if}{post.likeCount}
                        </Button>
                        <Button
                            size="sm"
                            variant="ghost"
                            class="px-2.5 text-sm tabular-nums"
                            aria-label={`View comments, ${post.commentCount} comments`}
                            onclick={() => comments.open(post)}
                        >
                            <SolarChatRoundDots class="size-5" />{post.commentCount}
                        </Button>
                        <Button href={post.link} target="_blank" rel="noopener noreferrer" size="sm" class="ml-auto">
                            <SolarSquareArrowRightUp class="size-4" />Open in Clash
                        </Button>
                    </footer>
                </PostCard>
            {/each}
            {#if loading}{#each { length: 3 }, i (i)}<PostCardSkeleton photo={tab === "base"} />{/each}{/if}
        </div>
    </div>
    {#if issue}
        <div class="flex flex-col items-center gap-4 py-8 text-center" role="alert">
            <p class="text-sm text-taupe-400">{issue}</p>
            <Button onclick={() => loadPosts(filters, cursor ?? undefined)}><SolarRefresh class="size-4.5" />Try again</Button>
        </div>
    {:else if cursor && !loading}
        <div {@attach infiniteScroll(() => loadPosts(filters, cursor ?? undefined))}></div>
    {/if}
</div>

<Comments bind:this={comments} canReview={data.canReview} onCount={updateCount} />
<Editor bind:this={editor} onSaved={saved} />
<ConfirmationDialog
    bind:open={hideOpen}
    title="Hide post?"
    description={`Members can't see "${hiding?.title}" anymore and its reports are cleared. You can restore it from Community in the admin panel.${hiding?.pinnedAt ? " It also loses its pin." : ""}`}
    confirmText="Hide post"
    tone="danger"
    onConfirm={() => hiding && act(hiding, "hide")}
/>
<ConfirmationDialog
    bind:open={deleteOpen}
    title="Delete post?"
    description={`"${deleting?.title}" is deleted with its likes, comments and reports. This cannot be undone.`}
    confirmText="Delete"
    tone="danger"
    onConfirm={() => deleting && act(deleting, "delete")}
/>
<Dialog
    bind:open={reportOpen}
    title="Report post"
    description="Tell the reviewers what's wrong."
    confirmText="Send report"
    onConfirm={() => reporting && act(reporting, "report")}
>
    <Select
        aria-label="Reason"
        options={Object.entries(reportReasons)
            .filter(([key]) => key !== "mismatched_image" || reporting?.kind === "base")
            .map(([value, label]) => ({ value, label }))}
        bind:value={reason}
    />
</Dialog>
<BasePhotoViewer bind:this={viewer} />
