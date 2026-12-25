import type { Attachment } from "svelte/attachments";

const open: HTMLElement[] = [];

function belongsTo(node: HTMLElement, target: Element) {
    if (node.contains(target)) return true;
    const own = `[aria-controls="${node.id}"]`;
    return !!target.closest(own) || !!target.closest("[data-part=control]")?.querySelector(own);
}

/** Ark closes a popup on the click. By then a tapped button has opened its drawer and left the popup stuck above it. */
export const tapAway = (close: () => void): Attachment<HTMLElement> => {
    return (node) => {
        open.push(node);
        let touched = false;
        const down = (event: PointerEvent) => (touched = event.pointerType === "touch");
        const click = (event: MouseEvent) => {
            const covered = getComputedStyle(node).pointerEvents === "none";
            if (!touched || covered || open.findLast((popup) => popup.dataset.state === "open") !== node || belongsTo(node, event.target as Element))
                return;
            event.preventDefault();
            event.stopImmediatePropagation();
            close();
        };
        window.addEventListener("pointerdown", down, true);
        window.addEventListener("click", click, true);
        return () => {
            open.splice(open.indexOf(node), 1);
            window.removeEventListener("pointerdown", down, true);
            window.removeEventListener("click", click, true);
        };
    };
};
