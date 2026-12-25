import { tick } from "svelte";

const ID = "glide";
const TIMING = { duration: 350, easing: "cubic-bezier(0.22, 1, 0.36, 1)", id: ID };

function place(el: Element) {
    const { left, top, height } = el.getBoundingClientRect();
    const size = el instanceof HTMLElement ? (parseFloat(getComputedStyle(el).fontSize) * height) / (el.offsetHeight || 1) : height;
    return { x: left, y: top + height / 2, size };
}

const hidden = (el: Element) => el.classList.contains("invisible");

/** Animates every `data-glide` element in `root` to where `change` puts it. Text being hidden fades in place. */
export async function glide(root: HTMLElement | null, change: () => void) {
    if (!root || matchMedia("(prefers-reduced-motion: reduce)").matches) return change();
    const before = [...root.querySelectorAll("[data-glide]")].map((el) => ({ el, from: place(el), wasHidden: hidden(el) }));
    change();
    await tick();
    for (const { el } of before) for (const running of el.getAnimations()) if (running.id === ID) running.cancel();
    const moves = before.filter(({ wasHidden }) => !wasHidden).map(({ el, from }) => ({ el, from, to: place(el) }));
    for (const { el, from, to } of moves) {
        const transform = `translate(${from.x - to.x}px, ${from.y - to.y}px) scale(${from.size / to.size || 1})`;
        el.animate(
            [
                { transformOrigin: "0 50%", transform },
                { transformOrigin: "0 50%", transform: hidden(el) ? transform : "none" },
            ],
            TIMING,
        );
    }
}

export const glideText = (shown: boolean) =>
    shown
        ? "transition-opacity delay-100 duration-200"
        : "invisible absolute opacity-0 transition-[opacity,visibility] duration-150 motion-reduce:transition-none";
