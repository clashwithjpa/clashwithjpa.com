import { prefersReducedMotion } from "svelte/motion";

export type Feel = { response: number; damping: number };

/** Unlike Svelte's own `Spring`, moves the same at every refresh rate and can be handed a swipe's speed. */
export class Spring {
    #current = $state(0);
    // Kept apart from the state, or an $effect calling `to` would rerun every frame.
    #value = 0;
    #speed = 0;
    #target = 0;
    #feel: Feel = { response: 0.4, damping: 1 };
    #precision: number;
    #frame = 0;
    #then = 0;

    constructor(precision: number) {
        this.#precision = precision;
    }

    get current() {
        return this.#current;
    }

    to(target: number, feel: Feel) {
        if (prefersReducedMotion.current) return this.jump(target);
        this.#target = target;
        this.#feel = feel;
        if (this.#frame) return;
        this.#then = performance.now();
        this.#frame = requestAnimationFrame(this.#tick);
    }

    jump(value: number, speed = 0) {
        cancelAnimationFrame(this.#frame);
        this.#frame = 0;
        this.#target = this.#value = this.#current = value;
        this.#speed = speed;
    }

    #tick = (now: number) => {
        this.#step(Math.max(now - this.#then, 0) / 1000);
        this.#then = Math.max(now, this.#then);
        const settled = Math.abs(this.#value - this.#target) < this.#precision && Math.abs(this.#speed) < this.#precision * 20;
        if (settled) return this.jump(this.#target);
        this.#current = this.#value;
        this.#frame = requestAnimationFrame(this.#tick);
    };

    // The exact damped spring solution, so a late frame lands where it should.
    #step(seconds: number) {
        const { response, damping } = this.#feel;
        const pull = (2 * Math.PI) / response;
        const away = this.#value - this.#target;
        const speed = this.#speed;
        const fade = Math.exp(-damping * pull * seconds);
        if (damping >= 1) {
            const drift = speed + pull * away;
            this.#value = this.#target + fade * (away + drift * seconds);
            this.#speed = fade * (speed - pull * drift * seconds);
            return;
        }
        const swing = pull * Math.sqrt(1 - damping ** 2);
        const cos = Math.cos(swing * seconds);
        const sin = Math.sin(swing * seconds) / swing;
        this.#value = this.#target + fade * (away * cos + (speed + damping * pull * away) * sin);
        this.#speed = fade * (speed * cos - (damping * pull * speed + pull ** 2 * away) * sin);
    }
}
