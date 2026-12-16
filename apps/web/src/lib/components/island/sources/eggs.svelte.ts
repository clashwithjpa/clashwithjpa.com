import archerQueen from "#lib/assets/art/archer-queen.avif?w=120&format=avif&enhanced";
import barbarianKing from "#lib/assets/art/barbarian-king.avif?w=120&format=avif&enhanced";
import goblinFacepalm from "#lib/assets/art/goblin-facepalm.avif";
import goblinSign from "#lib/assets/art/goblin-sign.avif?w=120&format=avif&enhanced";
import goldStorage from "#lib/assets/art/gold-storage.avif?w=120&format=avif&enhanced";
import grandWarden from "#lib/assets/art/grand-warden.avif?w=120&format=avif&enhanced";
import { storage } from "#lib/utils/storage.svelte.js";
import { island } from "../island.svelte";

const EGGS = [
    { art: goblinSign, text: "psst… got any gold?", sub: "A goblin, probably" },
    { art: barbarianKing, text: "Nah, I'd win", sub: "Barbarian King, before every war" },
    { art: grandWarden, text: "Stand proud, you're strong", sub: "The Warden believes in you" },
    { art: archerQueen, text: "Both attacks used?", sub: "The Queen is watching" },
    { art: goldStorage, text: "Your storages look full", sub: "Just saying" },
    { art: goblinFacepalm, text: "Someone forgot to attack again", sub: "We don't talk about it" },
];

// Kept rare on purpose: at most one per browser session, only some sessions get
// one at all, and only once the page has sat idle with nothing else showing.
const CHANCE = 0.35;
const IDLE_MS = 45_000;
const SEEN_KEY = "jpa:island-egg-seen";

function seen() {
    try {
        return sessionStorage.getItem(SEEN_KEY) !== null;
    } catch {
        return true;
    }
}

function markSeen() {
    try {
        sessionStorage.setItem(SEEN_KEY, "1");
    } catch {
        // Without session storage the egg may show again next load, which is fine.
    }
}

export function watchEggs() {
    const lucky = Math.random() < CHANCE;

    $effect(() => {
        if (!lucky || !storage.islandEggs || seen()) return;
        if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;

        let timer: ReturnType<typeof setTimeout>;
        const arm = () => {
            clearTimeout(timer);
            timer = setTimeout(fire, IDLE_MS);
        };
        const fire = () => {
            if (island.current || island.expanded || document.hidden) return arm();
            markSeen();
            stop();
            const egg = EGGS[Math.floor(Math.random() * EGGS.length)]!;
            island.show("egg", egg);
        };
        const events = ["pointermove", "keydown", "scroll", "touchstart"] as const;
        const stop = () => {
            clearTimeout(timer);
            for (const e of events) window.removeEventListener(e, arm, true);
        };

        for (const e of events) window.addEventListener(e, arm, { capture: true, passive: true });
        arm();
        return stop;
    });
}
