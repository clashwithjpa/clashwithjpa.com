import { getPopupHost } from "./popupHost";

export type Placement =
    | "top"
    | "top-start"
    | "top-end"
    | "bottom"
    | "bottom-start"
    | "bottom-end"
    | "left"
    | "left-start"
    | "left-end"
    | "right"
    | "right-start"
    | "right-end";

export const POPUP = "pop-panel [--bar-end:1rem] [--bar-start:1rem] rounded-3xl bg-taupe-800 text-taupe-100 shadow-2xl shadow-black/40 outline-none";
export const OPTION =
    "flex cursor-pointer items-center gap-2 rounded-2xl px-3 py-2 text-sm text-taupe-200 transition-colors duration-150 outline-none select-none data-highlighted:bg-taupe-700 data-highlighted:text-taupe-50 data-disabled:cursor-not-allowed data-disabled:opacity-50";

/** Inside a table it has to scroll with its cell, so it skips repositioning. */
export function usePopupLayer() {
    const host = getPopupHost();
    return {
        get container() {
            return host?.container() ?? undefined;
        },
        layer: host ? "" : "z-9999",
        positioning: host
            ? {
                  boundary: () => host.boundary() ?? document.documentElement,
                  listeners: { ancestorScroll: false, ancestorResize: true, elementResize: true, layoutShift: true },
              }
            : {},
    };
}

export const TOOLTIP = "pop-panel z-9999 max-w-72 rounded-xl bg-taupe-700 px-3 py-1.5 text-xs wrap-anywhere text-taupe-50 shadow-lg shadow-black/30";
