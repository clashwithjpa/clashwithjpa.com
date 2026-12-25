/** Who a request is for, most urgent first. */
export const LANES = ["staff", "member", "live", "api", "sync"] as const;
export type Lane = (typeof LANES)[number];

const MIN_RATE = 2;
const MAX_PAUSE_MS = 10 * 60_000;

export type SchedulerOptions = {
    perSecond?: number;
    syncPerSecond?: number;
};

class Bucket {
    private tokens: number;
    private at = Date.now();

    constructor(
        private size: number,
        public rate: number,
    ) {
        this.tokens = size;
    }

    refill() {
        const now = Date.now();
        this.tokens = Math.min(this.size, this.tokens + ((now - this.at) / 1000) * this.rate);
        this.at = now;
    }

    take() {
        this.tokens -= 1;
    }

    empty() {
        this.tokens = 0;
    }

    has(count: number) {
        return this.tokens >= count;
    }

    msUntil(count: number) {
        return this.has(count) ? 0 : ((count - this.tokens) / this.rate) * 1000;
    }
}

export class Ticket {
    readonly ready: Promise<void>;
    go!: () => void;

    constructor(public lane: Lane) {
        this.ready = new Promise((resolve) => (this.go = resolve));
    }
}

/** One queue for every request to the game. An urgent request goes first, and `sync` only gets what nobody else needs. */
export class RequestScheduler {
    private queues: Record<Lane, Ticket[]> = { staff: [], member: [], live: [], api: [], sync: [] };
    private timer: ReturnType<typeof setTimeout> | null = null;
    private perSecond: number;
    private all: Bucket;
    private sync: Bucket;
    private blockedUntil = 0;
    private syncBlockedUntil = 0;
    private syncPauseMs = 0;
    private recoveredAt = Date.now();

    constructor({ perSecond = 30, syncPerSecond = 10 }: SchedulerOptions = {}) {
        this.perSecond = perSecond;
        this.all = new Bucket(perSecond, perSecond);
        this.sync = new Bucket(1, syncPerSecond);
    }

    enqueue(lane: Lane): Ticket {
        const ticket = new Ticket(lane);
        this.queues[lane].push(ticket);
        this.drain();
        return ticket;
    }

    promote(ticket: Ticket, lane: Lane) {
        const queue = this.queues[ticket.lane];
        const index = queue.indexOf(ticket);
        if (index < 0) return;
        queue.splice(index, 1);
        ticket.lane = lane;
        this.queues[lane].push(ticket);
        this.drain();
    }

    throttled(retryAfterMs = 1000) {
        const now = Date.now();
        // One burst can bring back several 429s, which are all the same mistake.
        if (now >= this.blockedUntil) this.all.rate = Math.max(MIN_RATE, this.all.rate / 2);
        this.all.empty();
        this.recoveredAt = now;
        this.blockedUntil = Math.max(this.blockedUntil, now + retryAfterMs);
        this.pauseSync();
    }

    pauseSync() {
        const now = Date.now();
        if (now < this.syncBlockedUntil) return;
        this.syncPauseMs = Math.min(MAX_PAUSE_MS, this.syncPauseMs * 2 || 30_000);
        this.syncBlockedUntil = now + this.syncPauseMs;
    }

    succeeded() {
        if (Date.now() >= this.syncBlockedUntil) this.syncPauseMs = 0;
    }

    private refill() {
        const now = Date.now();
        if (this.all.rate < this.perSecond && now >= this.blockedUntil) {
            const seconds = (now - this.recoveredAt) / 1000;
            this.all.rate = Math.min(this.perSecond, this.all.rate + seconds * (this.perSecond / 60));
        }
        this.recoveredAt = now;
        this.all.refill();
        this.sync.refill();
    }

    private waitFor(lane: Lane) {
        const now = Date.now();
        const wait = Math.max(this.blockedUntil - now, this.all.msUntil(1));
        if (lane !== "sync") return wait;
        // Half the bucket stays full, so someone opening a page never waits behind a sync.
        return Math.max(wait, this.syncBlockedUntil - now, this.all.msUntil(this.perSecond / 2), this.sync.msUntil(1));
    }

    private drain() {
        if (this.timer) clearTimeout(this.timer);
        this.timer = null;
        this.refill();
        for (;;) {
            const lane = LANES.find((l) => this.queues[l].length);
            if (!lane) return;
            const wait = this.waitFor(lane);
            if (wait > 0) {
                this.timer = setTimeout(() => this.drain(), Math.ceil(wait));
                return;
            }
            this.all.take();
            if (lane === "sync") this.sync.take();
            this.queues[lane].shift()!.go();
        }
    }

    destroy() {
        if (this.timer) clearTimeout(this.timer);
        this.timer = null;
        for (const lane of LANES) this.queues[lane] = [];
    }
}
