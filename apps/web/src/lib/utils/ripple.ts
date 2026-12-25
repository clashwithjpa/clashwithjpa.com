const DISABLED = ":disabled, [aria-disabled='true'], [data-disabled]";

function ink(target: HTMLElement, x: number, y: number) {
    const { width, height } = target.getBoundingClientRect();
    const radius = Math.hypot(Math.max(x, width - x), Math.max(y, height - y));
    const layer = document.createElement("span");
    layer.className = "tap-layer";
    layer.ariaHidden = "true";
    const el = document.createElement("span");
    el.className = "tap-ink";
    Object.assign(el.style, { left: `${x - radius}px`, top: `${y - radius}px`, width: `${radius * 2}px`, height: `${radius * 2}px` });
    layer.append(el);
    target.append(layer);

    return () => {
        el.dataset.released = "";
        setTimeout(() => layer.remove(), 340);
    };
}

const tapTarget = (event: Event) => {
    const el = event.target instanceof Element ? event.target.closest<HTMLElement>(".tap") : null;
    return el && !el.matches(DISABLED) ? el : null;
};

export function installRipple(root: Document = document) {
    const reduced = matchMedia("(prefers-reduced-motion: reduce)");
    const abort = new AbortController();
    const { signal } = abort;

    root.addEventListener(
        "pointerdown",
        (event) => {
            const target = tapTarget(event);
            if (!target || event.button !== 0 || reduced.matches) return;
            const rect = target.getBoundingClientRect();
            const fade = ink(target, event.clientX - rect.left, event.clientY - rect.top);
            const held = new AbortController();
            const release = () => {
                held.abort();
                fade();
            };
            for (const type of ["pointerup", "pointercancel", "dragend"]) root.addEventListener(type, release, { signal: held.signal });
        },
        { signal, capture: true, passive: true },
    );

    root.addEventListener(
        "keydown",
        (event) => {
            if (event.repeat || reduced.matches || (event.key !== "Enter" && event.key !== " ")) return;
            if (!(event.target instanceof HTMLElement) || !event.target.matches(".tap:not(:disabled)")) return;
            const { width, height } = event.target.getBoundingClientRect();
            setTimeout(ink(event.target, width / 2, height / 2), 160);
        },
        { signal, capture: true, passive: true },
    );

    return () => abort.abort();
}
