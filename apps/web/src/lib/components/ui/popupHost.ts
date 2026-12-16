import { getContext, setContext } from "svelte";

const KEY = Symbol("popup-host");

export type PopupHost = {
    container: () => HTMLElement | null;
    boundary: () => HTMLElement | null;
};

export function setPopupHost(host: PopupHost) {
    setContext(KEY, host);
}

export function getPopupHost(): PopupHost | undefined {
    return getContext(KEY);
}

export function clearPopupHost() {
    setContext(KEY, undefined);
}
