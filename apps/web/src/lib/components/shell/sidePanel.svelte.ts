import type { Snippet } from "svelte";

export type PanelView = {
    key: string | null;
    title?: string;
    description?: string;
    lead?: Snippet;
    sub?: Snippet;
    content: Snippet;
    onClose?: () => void;
};

export const MAX_STACK = 3;

class SidePanelStore {
    #stack = $state.raw<PanelView[]>([]);

    /** The front one is last. */
    get stack() {
        return this.#stack;
    }

    get isOpen() {
        return this.#stack.length > 0;
    }

    isOpenFor(content: Snippet, key: string) {
        return this.#stack.some((view) => view.content === content && view.key === key);
    }

    open(view: PanelView, stacked = false) {
        const at = this.#stack.findIndex((v) => v.content === view.content);
        const depth = at >= 0 ? at : stacked ? Math.min(this.#stack.length, MAX_STACK - 1) : 0;
        this.#set([...this.#stack.slice(0, depth), view]);
    }

    closeFrom(depth: number) {
        this.#set(this.#stack.slice(0, depth));
    }

    close(content: Snippet) {
        const at = this.#stack.findIndex((view) => view.content === content);
        if (at >= 0) this.closeFrom(at);
    }

    retitle(content: Snippet, title?: string, description?: string) {
        const at = this.#stack.findIndex((view) => view.content === content);
        const view = this.#stack[at];
        if (!view || (view.title === title && view.description === description)) return;
        this.#stack = this.#stack.with(at, { ...view, title, description });
    }

    #set(next: PanelView[]) {
        const previous = this.#stack;
        this.#stack = next;
        for (const view of previous.toReversed()) if (!next.some((v) => v.content === view.content)) view.onClose?.();
    }
}

export const sidePanel = new SidePanelStore();
