import type { Attachment } from "svelte/attachments";

export function scrollParent(el: HTMLElement) {
    for (let parent = el.parentElement; parent; parent = parent.parentElement) {
        if (/auto|scroll/.test(getComputedStyle(parent).overflowY)) return parent;
    }
    return null;
}

/** Fires once per mount, so render it only while there's a next page. */
export const infiniteScroll =
    (loadMore: () => unknown): Attachment<HTMLElement> =>
    (node) => {
        const observer = new IntersectionObserver(
            ([entry]) => {
                if (!entry?.isIntersecting) return;
                observer.disconnect();
                loadMore();
            },
            { root: scrollParent(node), rootMargin: "600px 0px" },
        );
        observer.observe(node);
        return () => observer.disconnect();
    };
