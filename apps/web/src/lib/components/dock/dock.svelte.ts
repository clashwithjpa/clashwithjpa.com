import { untrack } from "svelte";

export type Tone = "success" | "info" | "neutral" | "warning" | "error" | "loading" | "impersonation";
export type NoticeAction = { label: string; onClick: () => unknown };
export type Notice = {
    id: string;
    tone: Tone;
    title: string;
    description?: string;
    action?: NoticeAction;
    progress?: number;
    duration: number | null;
    repeats: number;
    order: number;
    surface: string | null;
    shownAt: number;
};
export type NoticeOptions = Partial<Pick<Notice, "id" | "description" | "action" | "progress" | "duration">>;

const DURATION: Record<Tone, number | null> = {
    success: 4000,
    info: 4000,
    neutral: 4000,
    warning: 6000,
    error: 6000,
    loading: null,
    impersonation: null,
};
const rank = (tone: Tone) => (tone === "impersonation" ? 0 : tone === "loading" ? 1 : 2);
const needsReading = (tone: Tone) => tone === "error" || tone === "warning";

const FRESH_MS = 1500;

let count = 0;

class Dock {
    #notices = $state.raw<Notice[]>([]);
    #lift = $state(0);
    #raised = 0;
    #surfaces = $state.raw<string[]>([]);
    #front = $derived(this.#surfaces.at(-1) ?? null);

    get lift() {
        return this.#lift;
    }

    /** Adds up, as one bar can slide in while another slides out. */
    raise(by: number) {
        this.#raised += by;
        this.#lift = Math.max(0, this.#raised);
    }

    /** `null` is the page itself, anything else an open dialog or drawer. */
    at(surface: string | null) {
        const mine = this.#notices.filter((n) => n.surface === surface && (surface === this.#front || rank(n.tone) < 2));
        const current = mine.reduce<Notice | null>(
            (best, n) => (!best || rank(n.tone) > rank(best.tone) || (rank(n.tone) === rank(best.tone) && n.order > best.order) ? n : best),
            null,
        );
        return { current, waiting: mine.filter((n) => n !== current && n.tone !== "impersonation").length };
    }

    // Untracked, or an $effect showing a notice would depend on the list it changes.
    show(tone: Tone, title: string, options: NoticeOptions = {}): string {
        return untrack(() => {
            const same = options.id
                ? undefined
                : this.#notices.find((n) => n.tone === tone && n.title === title && n.description === options.description);
            const id = options.id ?? same?.id ?? `notice-${++count}`;
            const notice: Notice = {
                ...options,
                id,
                tone,
                title,
                duration: options.duration === undefined ? DURATION[tone] : options.duration,
                repeats: same ? same.repeats + 1 : 1,
                order: ++count,
                surface: rank(tone) < 2 ? null : this.#front,
                shownAt: Date.now(),
            };
            const kept = this.#notices.filter((n) => n.id !== id && (rank(tone) < 2 || rank(n.tone) < 2 || needsReading(n.tone)));
            this.#notices = [...kept, notice];
            return id;
        });
    }

    open(surface: string) {
        untrack(() => {
            this.#notices = this.#notices.filter((n) => rank(n.tone) < 2 || needsReading(n.tone) || n.action);
            this.#surfaces = [...this.#surfaces, surface];
        });
        // Deferred, as a teardown reads the values from before the change and would drop a message shown while closing.
        return () => queueMicrotask(() => this.#close(surface));
    }

    #close(surface: string) {
        this.#surfaces = this.#surfaces.filter((s) => s !== surface);
        const now = Date.now();
        this.#notices = this.#notices.flatMap((n) => {
            if (n.surface !== surface) return n;
            const keep = n.action || now - n.shownAt < FRESH_MS;
            return keep ? { ...n, surface: this.#front } : [];
        });
    }

    dismiss(id: string) {
        untrack(() => (this.#notices = this.#notices.filter((n) => n.id !== id)));
    }
}

export const dock = new Dock();
