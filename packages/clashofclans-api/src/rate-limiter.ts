export class RateLimiter {
    private tokens: number;
    private maxTokens: number;
    private refillRate: number; // tokens per second
    private lastRefill: number;
    private queue: (() => void)[] = [];
    private drainTimer: ReturnType<typeof setInterval> | null = null;

    constructor(options?: { maxTokens?: number; refillRate?: number }) {
        this.maxTokens = options?.maxTokens ?? 30;
        this.refillRate = options?.refillRate ?? 30;
        this.tokens = this.maxTokens;
        this.lastRefill = Date.now();
    }

    private refill(): void {
        const now = Date.now();
        const elapsed = (now - this.lastRefill) / 1000;
        const newTokens = elapsed * this.refillRate;
        this.tokens = Math.min(this.maxTokens, this.tokens + newTokens);
        this.lastRefill = now;
    }

    private drain(): void {
        this.refill();
        while (this.queue.length > 0 && this.tokens >= 1) {
            this.tokens -= 1;
            const resolve = this.queue.shift()!;
            resolve();
        }

        if (this.queue.length === 0 && this.drainTimer !== null) {
            clearInterval(this.drainTimer);
            this.drainTimer = null;
        }
    }

    acquire(): Promise<void> {
        this.refill();

        if (this.tokens >= 1) {
            this.tokens -= 1;
            return Promise.resolve();
        }

        return new Promise<void>((resolve) => {
            this.queue.push(resolve);

            if (this.drainTimer === null) {
                const intervalMs = Math.ceil(1000 / this.refillRate);
                this.drainTimer = setInterval(() => this.drain(), intervalMs);
            }
        });
    }

    destroy(): void {
        if (this.drainTimer !== null) {
            clearInterval(this.drainTimer);
            this.drainTimer = null;
        }
        this.queue = [];
    }
}
