import type { Attachment } from "svelte/attachments";

/** Chromium freezes a scroll animation's last value once nothing overflows. */
export const edgeFade: Attachment<HTMLElement> = (node) => {
    const check = () => node.toggleAttribute("data-overflowing", node.scrollWidth > node.clientWidth || node.scrollHeight > node.clientHeight);
    const sizes = new ResizeObserver(check);
    const watch = () => {
        sizes.disconnect();
        for (const el of [node, ...node.children]) sizes.observe(el);
    };
    const children = new MutationObserver(watch);
    children.observe(node, { childList: true });
    watch();
    return () => {
        sizes.disconnect();
        children.disconnect();
    };
};
