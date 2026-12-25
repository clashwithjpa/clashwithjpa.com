<script lang="ts">
    import { cn } from "#lib/utils.js";
    import { untrack } from "svelte";
    import { on } from "svelte/events";
    import { prefersReducedMotion } from "svelte/motion";
    import { fade } from "svelte/transition";

    interface Props {
        viewport: HTMLElement | null | undefined;
        tone?: "taupe" | "coc";
    }

    let { viewport, tone = "taupe" }: Props = $props();

    type Axis = "x" | "y";
    type Insets = { start: number; end: number; layer: number };
    type Bar = { top: number; left: number; track: number; size: number; start: number; range: number };
    /** `direction` is 0 on the thumb, otherwise the way the track was pressed. */
    type Press = { axis: Axis; pointer: number; at: number; grip: number; direction: number; since: number };

    const AXES: Axis[] = ["y", "x"];
    const MIN_THUMB = 32;
    const STRIP = 12;
    const PAD = 4;
    const LINGER_MS = 900;
    const HOLD_MS = 300;
    const GLIDE_MS = 100;

    let bars = $state.raw<Partial<Record<Axis, Bar>>>({});
    let layer = $state(0);
    let scrolling = $state({ x: false, y: false });
    let hovered = $state<Axis | null>(null);
    let press = $state.raw<Press | null>(null);
    let glide = $state.raw<{ axis: Axis; left: number } | null>(null);
    const scrolledAt = { x: 0, y: 0 };

    const isPage = $derived(viewport === viewport?.ownerDocument.documentElement);
    const awake = (axis: Axis) => scrolling[axis] || hovered === axis || press?.axis === axis || glide?.axis === axis;
    const running = $derived(AXES.some(awake));

    const offset = (el: HTMLElement, axis: Axis) => (axis === "y" ? el.scrollTop : el.scrollLeft);
    const page = (el: HTMLElement, axis: Axis) => (axis === "y" ? el.clientHeight : el.clientWidth);
    const scroll = (el: HTMLElement, axis: Axis, to: number) => el.scrollTo({ [axis === "y" ? "top" : "left"]: to, behavior: "instant" });
    const along = (axis: Axis, e: PointerEvent) => {
        const strip = (e.currentTarget as HTMLElement).getBoundingClientRect();
        return axis === "y" ? e.clientY - strip.top : e.clientX - strip.left;
    };

    function readInsets(el: HTMLElement): Insets {
        const style = getComputedStyle(el);
        const px = (name: string) => parseFloat(style.getPropertyValue(name)) || 0;
        return {
            start: PAD + Math.max(px("--bar-start"), px("border-top-right-radius") / 2),
            end: PAD + Math.max(px("--bar-end"), px("border-bottom-right-radius") / 2),
            layer: Math.max(isPage ? 50 : 30, parseInt(style.zIndex) || 0),
        };
    }

    function measure(el: HTMLElement, { start, end }: Insets) {
        const top = el.offsetTop + el.clientTop;
        const left = el.offsetLeft + el.clientLeft;
        const { clientWidth: width, clientHeight: height } = el;
        const bar = (axis: Axis, total: number, track: number, at: { top: number; left: number }): Bar | undefined => {
            const range = total - page(el, axis);
            if (range <= 1 || track <= MIN_THUMB) return;
            const size = Math.max(MIN_THUMB, (page(el, axis) / total) * track);
            return { ...at, track, size, range, start: Math.min(Math.max(offset(el, axis) / range, 0), 1) * (track - size) };
        };
        return {
            y: bar("y", el.scrollHeight, height - start - end, { top: top + start, left: left + width - STRIP }),
            x: bar("x", el.scrollWidth, width - end * 2, { top: top + height - STRIP, left: left + end }),
        };
    }

    /** Counts down a distance, so a wheel or rows loading above can move the list meanwhile. */
    function advance(el: HTMLElement, now: number, elapsed: number) {
        if (press?.direction && now - press.since > HOLD_MS) {
            const { axis, at, direction } = press;
            const { start, size, track, range } = bars[axis]!;
            const left = (((direction > 0 ? at - size : at) - start) / (track - size)) * range;
            glide = { axis, left: left * direction > 0 ? left : 0 };
        }
        if (!glide) return;
        const { axis, left } = glide;
        const share = prefersReducedMotion.current ? 1 : 1 - Math.exp(-elapsed / GLIDE_MS);
        const step = Math.sign(left) * Math.min(Math.abs(left), Math.max(1, Math.abs(left) * share));
        const before = offset(el, axis);
        scroll(el, axis, before + step);
        const moved = offset(el, axis) - before;
        glide.left -= moved;
        if (!moved || Math.abs(glide.left) < 1) glide = null;
    }

    $effect(() => {
        const el = viewport;
        if (!el || !window.matchMedia("(pointer: fine)").matches) return;
        el.dataset.overlayScrollbar = "";
        const last = { x: el.scrollLeft, y: el.scrollTop };

        const stop = [
            on(isPage ? window : el, "scroll", () => {
                for (const axis of AXES) {
                    if (offset(el, axis) === last[axis]) continue;
                    last[axis] = offset(el, axis);
                    scrolledAt[axis] = performance.now();
                    scrolling[axis] = true;
                }
            }),
            on(el, "pointermove", (e) => {
                // A list or popup inside this one has its own bar. A held button means a drag or a text selection.
                const own = e.pointerType === "mouse" && !e.buttons && (e.target as Element).closest("[data-overlay-scrollbar]") === el;
                const { right, bottom } = isPage ? { right: el.clientWidth, bottom: el.clientHeight } : el.getBoundingClientRect();
                hovered = !own ? null : right - e.clientX <= STRIP ? "y" : bottom - e.clientY <= STRIP ? "x" : null;
            }),
            on(el, "pointerleave", () => (hovered = null)),
        ];
        return () => {
            delete el.dataset.overlayScrollbar;
            for (const off of stop) off();
        };
    });

    // Loading rows and resizing panels fire no event to listen for.
    $effect(() => {
        const el = viewport;
        if (!el || !running) return;
        const insets = readInsets(el);
        layer = insets.layer;
        let last = performance.now();
        let raf = 0;
        const frame = (now: number) => {
            advance(el, now, Math.max(now - last, 0));
            last = now;
            bars = measure(el, insets);
            for (const axis of AXES) if (scrolling[axis] && now - scrolledAt[axis] > LINGER_MS) scrolling[axis] = false;
            if (hovered && !bars[hovered]) hovered = null;
            if (press && !bars[press.axis]) letGo();
            raf = requestAnimationFrame(frame);
        };
        untrack(() => frame(last));
        return () => {
            cancelAnimationFrame(raf);
            glide = null;
        };
    });

    function grab(axis: Axis, e: PointerEvent) {
        e.preventDefault();
        const bar = bars[axis];
        if (e.button !== 0 || !viewport || !bar) return;
        (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
        const at = along(axis, e);
        const grip = at - bar.start;
        const direction = grip < 0 ? -1 : grip > bar.size ? 1 : 0;
        press = { axis, pointer: e.pointerId, at, grip, direction, since: performance.now() };
        const left = glide?.axis === axis ? glide.left : 0;
        glide = direction ? { axis, left: left + direction * page(viewport, axis) * 0.875 } : null;
    }

    function drag(e: PointerEvent) {
        if (!viewport || press?.pointer !== e.pointerId) return;
        const { axis, grip, direction } = press;
        press.at = along(axis, e);
        const { track, size, range } = bars[axis]!;
        if (!direction) scroll(viewport, axis, ((press.at - grip) / (track - size)) * range);
    }

    function letGo() {
        if (press && performance.now() - press.since > HOLD_MS) glide = null;
        press = null;
    }

    // The strip covers the scroller's edge, so it has to pass the wheel on.
    function passWheel(e: WheelEvent) {
        if (!viewport || e.ctrlKey) return;
        e.preventDefault();
        const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? viewport.clientHeight : 1;
        viewport.scrollBy({ top: e.deltaY * unit, left: e.deltaX * unit, behavior: "instant" });
    }

    const COLORS = {
        taupe: { idle: "bg-taupe-600/60", hover: "bg-taupe-500/80", press: "bg-taupe-400/80" },
        coc: {
            idle: "border border-black/50 bg-parchment/40",
            hover: "border border-black/50 bg-parchment/60",
            press: "border border-black/50 bg-parchment/70",
        },
    };
</script>

<svelte:window onblur={letGo} />

{#each AXES as axis (axis)}
    {const bar = $derived(bars[axis])}
    {const look = $derived(press?.axis === axis ? "press" : hovered === axis ? "hover" : "idle")}
    {#if bar && awake(axis)}
        <div
            class={cn("touch-none", isPage ? "fixed" : "pointer-events-auto absolute", axis === "y" ? "w-3" : "h-3")}
            style="top: {bar.top}px; left: {bar.left}px; {axis === 'y' ? 'height' : 'width'}: {bar.track}px; z-index: {layer}"
            role="presentation"
            aria-hidden="true"
            data-scrollbar
            data-no-drag
            onpointerenter={() => (hovered = axis)}
            onpointerleave={() => (hovered = null)}
            onpointerdown={(e) => grab(axis, e)}
            onpointermove={drag}
            onlostpointercapture={letGo}
            onwheel={passWheel}
            transition:fade={{ duration: 300 }}
        >
            <div
                class={cn(
                    "absolute rounded-full transition-[width,height,background-color] duration-300",
                    axis === "y" ? "top-0 right-0.5" : "bottom-0.5 left-0",
                    axis === "y" ? (look === "idle" ? "w-1.5" : "w-2.5") : look === "idle" ? "h-1.5" : "h-2.5",
                    COLORS[tone][look],
                )}
                style={axis === "y" ? `height: ${bar.size}px; translate: 0 ${bar.start}px` : `width: ${bar.size}px; translate: ${bar.start}px`}
            ></div>
        </div>
    {/if}
{/each}
