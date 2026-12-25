import type { Attachment } from "svelte/attachments";

export const dragToScroll: Attachment<HTMLElement> = (node) => {
    let startX = 0;
    let startLeft = 0;
    let dragged = false;

    const move = (event: PointerEvent) => {
        const dx = event.clientX - startX;
        if (!dragged && Math.abs(dx) < 5) return;
        dragged = true;
        node.scrollLeft = startLeft - dx;
    };
    const stop = () => {
        window.removeEventListener("pointermove", move);
        window.removeEventListener("pointerup", stop);
        window.removeEventListener("pointercancel", stop);
    };
    const start = (event: PointerEvent) => {
        if (event.pointerType !== "mouse" || event.button !== 0) return;
        startX = event.clientX;
        startLeft = node.scrollLeft;
        dragged = false;
        window.addEventListener("pointermove", move);
        window.addEventListener("pointerup", stop);
        window.addEventListener("pointercancel", stop);
    };
    const swallowClick = (event: MouseEvent) => {
        if (!dragged) return;
        dragged = false;
        event.stopPropagation();
        event.preventDefault();
    };

    const noNativeDrag = (event: DragEvent) => event.preventDefault();

    node.addEventListener("pointerdown", start);
    node.addEventListener("dragstart", noNativeDrag);
    node.addEventListener("click", swallowClick, { capture: true });
    return () => {
        stop();
        node.removeEventListener("pointerdown", start);
        node.removeEventListener("dragstart", noNativeDrag);
        node.removeEventListener("click", swallowClick, { capture: true });
    };
};
