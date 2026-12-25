const SCROLLER = ".overflow-auto, .overflow-y-auto, .overflow-x-auto";
const LINGER = 900;

/** A scrollbar's own `:hover` can't transition in CSS. */
export function trackScrollbars() {
    let hovered: HTMLElement | null = null;
    const timers = new Map<HTMLElement, ReturnType<typeof setTimeout>>();

    const hover = (el: HTMLElement | null) => {
        if (el === hovered) return;
        hovered?.removeAttribute("data-bar-hover");
        el?.setAttribute("data-bar-hover", "");
        hovered = el;
    };
    const settle = (el: HTMLElement) => {
        clearTimeout(timers.get(el));
        timers.delete(el);
        el.removeAttribute("data-scrolling");
    };
    const onMove = (event: PointerEvent) => {
        const el = event.target;
        if (event.pointerType === "mouse" && !event.buttons) {
            for (const scroller of timers.keys()) if (!(el instanceof Node && scroller.contains(el))) settle(scroller);
        }
        const onBar =
            event.pointerType === "mouse" &&
            el instanceof HTMLElement &&
            el.matches(SCROLLER) &&
            (event.offsetX >= el.clientWidth || event.offsetY >= el.clientHeight);
        hover(onBar ? el : null);
    };
    const onLeave = () => hover(null);
    const onScroll = (event: Event) => {
        const el = event.target;
        if (!(el instanceof HTMLElement) || !el.matches(SCROLLER)) return;
        clearTimeout(timers.get(el));
        el.setAttribute("data-scrolling", "");
        timers.set(
            el,
            setTimeout(() => settle(el), LINGER),
        );
    };

    const passive = { passive: true };
    document.addEventListener("pointermove", onMove, passive);
    document.documentElement.addEventListener("pointerleave", onLeave);
    document.addEventListener("scroll", onScroll, { passive: true, capture: true });
    return () => {
        document.removeEventListener("pointermove", onMove);
        document.documentElement.removeEventListener("pointerleave", onLeave);
        document.removeEventListener("scroll", onScroll, { capture: true });
        timers.forEach(clearTimeout);
        hover(null);
    };
}
