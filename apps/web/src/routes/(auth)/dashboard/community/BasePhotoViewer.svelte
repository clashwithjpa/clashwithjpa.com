<script lang="ts">
    import Button from "#lib/components/ui/Button.svelte";
    import Spinner from "#lib/components/ui/Spinner.svelte";
    import { Dialog } from "@ark-ui/svelte/dialog";
    import { Portal } from "@ark-ui/svelte/portal";
    import SolarClose from "~icons/solar/close-linear";
    import SolarDownload from "~icons/solar/download-minimalistic-linear";
    import SolarGalleryOff from "~icons/solar/gallery-off-bold-duotone";
    import SolarZoomIn from "~icons/solar/magnifer-zoom-in-linear";
    import SolarZoomOut from "~icons/solar/magnifer-zoom-out-linear";
    import SolarSquareArrowRightUp from "~icons/solar/square-arrow-right-up-linear";
    import Author from "./Author.svelte";
    import { about, mediaUrl, type Post } from "./community";

    const SCALE = 2.5;
    const CENTER = { x: 50, y: 50 };

    let isOpen = $state(false);
    let post = $state.raw<Post>();
    let ratio = $state(0);
    let loaded = $state(false);
    let failed = $state(false);
    let zoomed = $state(false);
    let origin = $state(CENTER);
    let saving = $state(false);
    let touch: { x: number; y: number; from: typeof CENTER; moved: boolean } | null = null;

    const full = $derived(post && mediaUrl(post, "full"));

    export function open(target: Post) {
        post = target;
        ratio = 0;
        loaded = failed = zoomed = false;
        origin = CENTER;
        isOpen = true;
    }

    const measure = (event: Event) => {
        const { naturalWidth, naturalHeight } = event.currentTarget as HTMLImageElement;
        ratio ||= naturalWidth / naturalHeight;
    };

    function aim(event: MouseEvent) {
        const box = (event.currentTarget as HTMLElement).getBoundingClientRect();
        origin = { x: ((event.clientX - box.left) / box.width) * 100, y: ((event.clientY - box.top) / box.height) * 100 };
    }

    function toggle(event: MouseEvent) {
        if (touch?.moved) return;
        if (!zoomed) aim(event);
        zoomed = !zoomed;
    }

    function press(event: PointerEvent) {
        touch = event.pointerType === "mouse" ? null : { x: event.clientX, y: event.clientY, from: origin, moved: false };
    }

    function drag(event: PointerEvent) {
        if (event.pointerType === "mouse") {
            if (zoomed) aim(event);
            return;
        }
        if (!touch) return;
        const { width, height } = (event.currentTarget as HTMLElement).getBoundingClientRect();
        const dx = event.clientX - touch.x;
        const dy = event.clientY - touch.y;
        if (Math.hypot(dx, dy) > 6) touch.moved = true;
        if (!zoomed) return;
        const pan = (from: number, by: number, size: number) => Math.min(100, Math.max(0, from - (by / size / (SCALE - 1)) * 100));
        origin = { x: pan(touch.from.x, dx, width), y: pan(touch.from.y, dy, height) };
    }

    async function save() {
        if (!post || !full) return;
        saving = true;
        try {
            // `download` is ignored for another origin, so the picture is fetched first.
            const response = await fetch(full, { credentials: "include" });
            if (!response.ok) throw new Error();
            const link = document.createElement("a");
            link.href = URL.createObjectURL(await response.blob());
            link.download = `${post.title.replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "") || "base"}.webp`;
            link.click();
            setTimeout(() => URL.revokeObjectURL(link.href), 10_000);
        } catch {
            window.open(full, "_blank", "noopener");
        } finally {
            saving = false;
        }
    }

    const panel = "rounded-2xl bg-taupe-900 shadow-lg shadow-black/40";
</script>

<Dialog.Root bind:open={isOpen} onExitComplete={() => (post = undefined)} lazyMount unmountOnExit>
    <Portal>
        <Dialog.Backdrop
            class="pointer-events-auto fixed inset-0 z-9999 bg-taupe-950/95 duration-200 data-[state=closed]:pointer-events-none data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:animate-in data-[state=open]:fade-in-0"
        />
        <Dialog.Positioner class="fixed inset-0 z-9999">
            <Dialog.Content
                aria-label={post?.title}
                class="flex size-full flex-col gap-4 overflow-hidden p-4 text-taupe-100 outline-none data-[state=closed]:animate-out data-[state=closed]:duration-150 data-[state=closed]:fade-out-0 data-[state=open]:animate-in data-[state=open]:duration-300 data-[state=open]:ease-smooth data-[state=open]:fade-in-0 data-[state=open]:zoom-in-97 md:p-6"
                onclick={(event: MouseEvent) => {
                    if (!(event.target as Element).closest("button, a, [data-keep]")) isOpen = false;
                }}
            >
                {#if post}
                    <header class="relative z-1 flex items-start justify-between gap-3">
                        <div class="min-w-0" data-keep><Author by={post} /></div>
                        <div class="flex shrink-0 gap-2">
                            <div class="flex gap-0.5 p-0.5 {panel}">
                                <Button
                                    size="icon"
                                    variant="ghost"
                                    tooltip={zoomed ? "Zoom out" : "Zoom in"}
                                    tooltipPlacement="bottom"
                                    disabled={failed}
                                    onclick={() => {
                                        origin = CENTER;
                                        zoomed = !zoomed;
                                    }}
                                >
                                    {#if zoomed}<SolarZoomOut />{:else}<SolarZoomIn />{/if}
                                </Button>
                                <Button
                                    size="icon"
                                    variant="ghost"
                                    href={full}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    tooltip="Open in a new tab"
                                    tooltipPlacement="bottom"
                                >
                                    <SolarSquareArrowRightUp />
                                </Button>
                                <Button
                                    size="icon"
                                    variant="ghost"
                                    tooltip="Download"
                                    tooltipPlacement="bottom"
                                    disabled={failed || saving}
                                    onclick={save}
                                >
                                    {#if saving}<Spinner class="size-4.5" />{:else}<SolarDownload />{/if}
                                </Button>
                            </div>
                            <div class="p-0.5 {panel}">
                                <Button size="icon" variant="ghost" tooltip="Close" tooltipPlacement="bottom" onclick={() => (isOpen = false)}>
                                    <SolarClose />
                                </Button>
                            </div>
                        </div>
                    </header>

                    <div class="@container-size grid min-h-0 flex-1 place-items-center">
                        {#if failed}
                            <p role="alert" class="flex flex-col items-center gap-2 text-sm text-taupe-300">
                                <SolarGalleryOff class="size-8" />This picture is unavailable
                            </p>
                        {:else}
                            <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
                            <div
                                data-keep
                                class={[
                                    "relative grid animate-in overflow-hidden rounded-2xl duration-200 fade-in-0 select-none *:[grid-area:1/1]",
                                    zoomed ? "cursor-zoom-out touch-none" : "cursor-zoom-in touch-pinch-zoom",
                                    !ratio && "invisible",
                                ]}
                                style:aspect-ratio={ratio || undefined}
                                style:width="min(100cqw, {100 * (ratio || 1)}cqh)"
                                onclick={toggle}
                                onpointerdown={press}
                                onpointermove={drag}
                            >
                                {#each ["thumbnail", "full"] as const as size (size)}
                                    <img
                                        src={mediaUrl(post, size)}
                                        alt={size === "full" ? `${post.title} layout` : ""}
                                        draggable="false"
                                        class={[
                                            "size-full transition-[scale,opacity] duration-300 ease-smooth motion-reduce:transition-none",
                                            size === "full" && !loaded && "opacity-0",
                                        ]}
                                        style:scale={zoomed ? SCALE : 1}
                                        style:transform-origin="{origin.x}% {origin.y}%"
                                        onload={(event) => {
                                            measure(event);
                                            if (size === "full") loaded = true;
                                        }}
                                        onerror={() => size === "full" && (failed = true)}
                                    />
                                {/each}
                            </div>
                            {#if !loaded}<Spinner class="pointer-events-none absolute size-8" />{/if}
                        {/if}
                    </div>

                    <footer class="self-center text-center" data-keep>
                        <Dialog.Title class="font-semibold wrap-anywhere text-taupe-50">{post.title}</Dialog.Title>
                        <p class="text-xs text-taupe-400">{about(post)}</p>
                    </footer>
                {/if}
            </Dialog.Content>
        </Dialog.Positioner>
    </Portal>
</Dialog.Root>
