import OverlayScrollbar from "#lib/components/ui/OverlayScrollbar.svelte";
import { mount, unmount, untrack } from "svelte";
import type { Attachment } from "svelte/attachments";

/** The parent has to be positioned if anything further out scrolls, or the bar is left behind. */
export const overlayScrollbar: Attachment<HTMLElement> = (viewport) => {
    const bar = untrack(() => mount(OverlayScrollbar, { target: viewport.parentElement!, props: { viewport } }));
    return () => void unmount(bar);
};
