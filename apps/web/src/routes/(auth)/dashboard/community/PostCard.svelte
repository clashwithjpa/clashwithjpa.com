<script lang="ts">
    import Badge from "#lib/components/ui/Badge.svelte";
    import Disclosure from "#lib/components/ui/Disclosure.svelte";
    import TownHall from "#lib/components/ui/TownHall.svelte";
    import { cn } from "#lib/utils.js";
    import type { Snippet } from "svelte";
    import SolarGalleryOff from "~icons/solar/gallery-off-bold-duotone";
    import SolarMagniferZoomIn from "~icons/solar/magnifer-zoom-in-linear";
    import SolarNotes from "~icons/solar/notes-bold-duotone";
    import SolarPin from "~icons/solar/pin-bold-duotone";
    import ArmyPreview from "./ArmyPreview.svelte";
    import Author from "./Author.svelte";
    import { about, mediaUrl, type Post } from "./community";
    import Notes from "./Notes.svelte";

    let {
        post,
        index,
        onView,
        menu,
        banner,
        class: className = "",
        children,
    }: {
        post: Post;
        index: number;
        onView: () => void;
        menu?: Snippet;
        banner?: Snippet;
        class?: string;
        children?: Snippet;
    } = $props();

    let failedRevision = $state<number | null>(null);
</script>

<article
    id="post-{post.id}"
    class={cn("stagger-card flex min-w-0 scroll-mt-14 flex-col gap-4 rounded-3xl bg-taupe-900 p-5", className)}
    style:--i={index % 12}
>
    {@render banner?.()}
    <Author by={post}>
        {#snippet actions()}
            {#if post.pinnedAt}<Badge content="Pinned" variant="blue" icon={SolarPin} />{/if}
            {@render menu?.()}
        {/snippet}
    </Author>

    <div class="flex items-center gap-3">
        {#if post.townHall}<TownHall level={post.townHall} class="size-10 shrink-0" />{/if}
        <div class="min-w-0">
            <h2 class="font-semibold wrap-anywhere text-taupe-50">{post.title}</h2>
            {#if post.townHall || post.kind === "base"}
                <p class="text-xs text-taupe-400">
                    {about(post)}
                </p>
            {/if}
        </div>
    </div>

    {#if post.army}
        <ArmyPreview army={post.army} compact />
    {:else if post.kind === "base"}
        <button
            type="button"
            class="tap group relative cursor-zoom-in overflow-clip rounded-2xl bg-taupe-800 outline-none hover:bg-taupe-700 focus-visible:ring-2 focus-visible:ring-taupe-400/70"
            onclick={onView}
        >
            {#if failedRevision === post.revision}
                <span class="flex aspect-video w-full flex-col items-center justify-center gap-2 text-sm text-taupe-400">
                    <SolarGalleryOff class="size-8" />Open the full image
                </span>
            {:else}
                <img
                    onerror={() => (failedRevision = post.revision)}
                    src={mediaUrl(post, "thumbnail")}
                    alt="View {post.title} layout"
                    class="aspect-video w-full object-contain"
                    loading="lazy"
                />
            {/if}
            <span class="absolute right-2 bottom-2 rounded-xl bg-taupe-950/80 p-2"><SolarMagniferZoomIn class="size-4" /></span>
        </button>
    {/if}

    {#if post.notesMarkdown}
        <Disclosure>
            {#snippet label()}<SolarNotes class="size-4.5" />Notes{/snippet}
            <Notes text={post.notesMarkdown} />
        </Disclosure>
    {/if}

    {@render children?.()}
</article>
