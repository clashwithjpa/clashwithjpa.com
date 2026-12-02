<script lang="ts">
    import { cn } from "#lib/utils.js";
    import type { Attachment } from "svelte/attachments";

    interface Props {
        viewport: HTMLElement | null | undefined;
        /** Pixels at the top of the viewport the vertical track skips, e.g. a sticky table header. */
        insetTop?: number;
        /** `coc` matches the public pages' PageScrollbar thumb. */
        tone?: "stone" | "coc";
    }

    let { viewport, insetTop = 0, tone = "stone" }: Props = $props();

    type Axis = "x" | "y";
    const AXES: Axis[] = ["y", "x"];

    const MIN_THUMB = 32;
    const IDLE_MS = 900;
    const EDGE_PX = 12;
    const PAD = 4;
    const REPEAT_DELAY_MS = 300;
    const REPEAT_EVERY_MS = 50;

    let enabled = $state(false);
    let frame = $state({ top: 0, left: 0, width: 0, height: 0 });
    let bars = $state({
        y: { scrollable: false, start: 0, size: 0 },
        x: { scrollable: false, start: 0, size: 0 },
    });
    let active = $state({ x: false, y: false });
    let nearEdge = $state({ x: false, y: false });
    let onStrip = $state({ x: false, y: false });
    let dragging = $state<Axis | null>(null);
    const visible = (axis: Axis) => bars[axis].scrollable && (active[axis] || nearEdge[axis] || onStrip[axis] || dragging === axis);

    const trackLength = (axis: Axis) => (axis === "y" ? frame.height : frame.width) - PAD * 2;

    function update(el: HTMLElement) {
        frame = {
            top: el.offsetTop + el.clientTop + insetTop,
            left: el.offsetLeft + el.clientLeft,
            width: el.clientWidth,
            height: el.clientHeight - insetTop,
        };
        const measure = (axis: Axis, client: number, total: number, offset: number) => {
            const scrollable = total > client + 1;
            if (!scrollable) return { scrollable, start: 0, size: 0 };
            const track = trackLength(axis);
            const size = Math.max(MIN_THUMB, (client / total) * track);
            return { scrollable, size, start: (offset / (total - client)) * (track - size) };
        };
        bars = {
            y: measure("y", el.clientHeight, el.scrollHeight, el.scrollTop),
            x: measure("x", el.clientWidth, el.scrollWidth, el.scrollLeft),
        };
    }

    $effect(() => {
        const el = viewport;
        // Touch devices already get a native overlay scrollbar, so only replace it for mouse users.
        if (!el || !window.matchMedia("(pointer: fine)").matches) return;
        enabled = true;
        el.dataset.overlayScrollbar = "";

        let raf = 0;
        const schedule = () => (raf ||= requestAnimationFrame(() => ((raf = 0), update(el))));
        const idle: Record<Axis, ReturnType<typeof setTimeout> | undefined> = { x: undefined, y: undefined };
        let last = { top: el.scrollTop, left: el.scrollLeft };

        const wake = (axis: Axis) => {
            active[axis] = true;
            clearTimeout(idle[axis]);
            idle[axis] = setTimeout(() => (active[axis] = false), IDLE_MS);
        };
        const onScroll = () => {
            schedule();
            if (el.scrollTop !== last.top) wake("y");
            if (el.scrollLeft !== last.left) wake("x");
            last = { top: el.scrollTop, left: el.scrollLeft };
        };
        const onPointerMove = (e: PointerEvent) => {
            if (e.pointerType !== "mouse") return;
            const rect = el.getBoundingClientRect();
            const y = rect.right - e.clientX <= EDGE_PX;
            const x = rect.bottom - e.clientY <= EDGE_PX;
            if (y !== nearEdge.y || x !== nearEdge.x) {
                nearEdge = { x, y };
                if (x || y) schedule();
            }
        };
        const onPointerLeave = () => (nearEdge = { x: false, y: false });

        schedule();
        el.addEventListener("scroll", onScroll, { passive: true });
        el.addEventListener("pointermove", onPointerMove, { passive: true });
        el.addEventListener("pointerleave", onPointerLeave);
        const observer = new ResizeObserver(schedule);
        observer.observe(el);

        return () => {
            delete el.dataset.overlayScrollbar;
            el.removeEventListener("scroll", onScroll);
            el.removeEventListener("pointermove", onPointerMove);
            el.removeEventListener("pointerleave", onPointerLeave);
            observer.disconnect();
            clearTimeout(idle.x);
            clearTimeout(idle.y);
            cancelAnimationFrame(raf);
            enabled = false;
        };
    });

    const along = (axis: Axis, e: PointerEvent, strip: HTMLElement) => {
        const rect = strip.getBoundingClientRect();
        return (axis === "y" ? e.clientY - rect.top : e.clientX - rect.left) - PAD;
    };
    const isOnThumb = (axis: Axis, at: number) => at >= bars[axis].start && at <= bars[axis].start + bars[axis].size;

    // The strip sits over the scroller, so wheel input landing on it has to be handed back.
    const forwardWheel: Attachment<HTMLElement> = (strip) => {
        const onWheel = (e: WheelEvent) => {
            const el = viewport;
            if (!el) return;
            e.preventDefault();
            const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? el.clientHeight : 1;
            el.scrollBy({ top: e.deltaY * unit, left: e.deltaX * unit, behavior: "instant" });
        };
        strip.addEventListener("wheel", onWheel, { passive: false });
        return () => strip.removeEventListener("wheel", onWheel);
    };

    function press(axis: Axis, event: PointerEvent) {
        const el = viewport;
        if (!el || event.button !== 0) return;
        event.preventDefault();
        const strip = event.currentTarget as HTMLElement;
        strip.setPointerCapture(event.pointerId);
        const side = axis === "y" ? "top" : "left";
        let at = along(axis, event, strip);
        let move: (e: PointerEvent) => void;
        let stop = () => {};

        if (isOnThumb(axis, at)) {
            dragging = axis;
            const range = axis === "y" ? el.scrollHeight - el.clientHeight : el.scrollWidth - el.clientWidth;
            const ratio = range / (trackLength(axis) - bars[axis].size);
            const start = { at, scroll: axis === "y" ? el.scrollTop : el.scrollLeft };
            move = (e) => el.scrollTo({ [side]: start.scroll + (along(axis, e, strip) - start.at) * ratio, behavior: "instant" });
        } else {
            const page = () => {
                const { start, size } = bars[axis];
                const direction = at < start ? -1 : at > start + size ? 1 : 0;
                if (!direction) return clearInterval(repeat);
                el.scrollBy({ [side]: direction * (axis === "y" ? el.clientHeight : el.clientWidth) * 0.875, behavior: "instant" });
                update(el);
            };
            let repeat: ReturnType<typeof setInterval> | undefined;
            page();
            const delay = setTimeout(() => (repeat = setInterval(page, REPEAT_EVERY_MS)), REPEAT_DELAY_MS);
            move = (e) => (at = along(axis, e, strip));
            stop = () => {
                clearTimeout(delay);
                clearInterval(repeat);
            };
        }

        const end = () => {
            dragging = null;
            stop();
            strip.removeEventListener("pointermove", move);
            strip.removeEventListener("pointerup", end);
            strip.removeEventListener("pointercancel", end);
        };
        strip.addEventListener("pointermove", move);
        strip.addEventListener("pointerup", end);
        strip.addEventListener("pointercancel", end);
    }

    const thumbClass = (axis: Axis) => {
        const wide = onStrip[axis] || dragging === axis;
        return cn(
            "pointer-events-none absolute rounded-full transition-[opacity,width,height,background-color] duration-300",
            axis === "y" ? (wide ? "right-0.5 w-2.5" : "right-0.5 w-1.5") : wide ? "bottom-0.5 h-2.5" : "bottom-0.5 h-1.5",
            tone === "coc"
                ? cn("border border-black/50", dragging === axis ? "bg-parchment/70" : wide ? "bg-parchment/60" : "bg-parchment/40")
                : dragging === axis
                  ? "bg-stone-400/80"
                  : wide
                    ? "bg-stone-500/80"
                    : "bg-stone-600/60",
            !visible(axis) && "opacity-0",
        );
    };
</script>

{#if enabled && (bars.y.scrollable || bars.x.scrollable)}
    <div
        class="pointer-events-none absolute z-30"
        style="top: {frame.top}px; left: {frame.left}px; width: {frame.width}px; height: {frame.height}px"
        aria-hidden="true"
    >
        {#each AXES as axis (axis)}
            {#if bars[axis].scrollable}
                <div
                    class={cn("absolute", axis === "y" ? "inset-y-0 right-0 w-3" : "inset-x-0 bottom-0 h-3", visible(axis) && "pointer-events-auto")}
                    role="presentation"
                    onpointerenter={() => (onStrip[axis] = true)}
                    onpointerleave={() => (onStrip[axis] = false)}
                    onpointerdown={(e) => press(axis, e)}
                    {@attach forwardWheel}
                >
                    <div
                        class={thumbClass(axis)}
                        style={axis === "y"
                            ? `top: ${PAD + bars.y.start}px; height: ${bars.y.size}px`
                            : `left: ${PAD + bars.x.start}px; width: ${bars.x.size}px`}
                    ></div>
                </div>
            {/if}
        {/each}
    </div>
{/if}
