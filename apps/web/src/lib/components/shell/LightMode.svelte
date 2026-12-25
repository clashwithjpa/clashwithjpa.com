<script lang="ts">
    import Toggle from "#lib/components/ui/Toggle.svelte";
    import { onDestroy, tick } from "svelte";
    import { cubicIn, cubicInOut, cubicOut } from "svelte/easing";
    import { prefersReducedMotion, Tween } from "svelte/motion";
    import { fade } from "svelte/transition";

    // A joke switch: turning it on summons a cat that pushes it back off.
    let lightMode = $state(false);
    let busy = $state(false);
    let attempts = 0;
    let calmTimer: ReturnType<typeof setTimeout> | undefined;
    let mood = $state<"curious" | "squint" | "angry">("curious");
    let hiss = $state(false);

    // Pixels from the switch's top left corner. `bend` curves the arm, `tilt` turns the paw.
    const SHOULDER = "60 13";
    const TUCKED = { x: 52, y: 18, bendX: 49, bendY: 7, tilt: -80 };
    const RAISED = { x: 53, y: 11, bendX: 55, bendY: 4, tilt: -14 };
    const TOUCH = { x: 49.5, y: 14, bendX: 55, bendY: 7, tilt: 0 };
    const PUSHED = { x: 29.5, y: 14, bendX: 45, bendY: 9, tilt: 0 };
    const AWAY = { x: 36, lean: 8 };
    const HERE = { x: 0, lean: 0 };

    const paw = new Tween(TUCKED);
    const body = new Tween(AWAY);
    const arm = $derived(`M${SHOULDER} Q${paw.current.bendX} ${paw.current.bendY} ${paw.current.x} ${paw.current.y}`);

    const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

    async function swat(checked: boolean) {
        // Switched on again while the cat is still out: the loop below goes back for it.
        if (!checked || busy) return;
        if (prefersReducedMotion.current) {
            // In the same tick the switch would never hear that it went off.
            await tick();
            lightMode = false;
            return;
        }
        busy = true;
        clearTimeout(calmTimer);
        while (lightMode) {
            await body.set(HERE, { duration: attempts ? 260 : 420, easing: cubicOut });
            while (lightMode) await shove();
            await body.set(AWAY, { duration: 300, easing: cubicIn });
        }
        busy = false;
        calmTimer = setTimeout(() => {
            attempts = 0;
            mood = "curious";
        }, 15_000);
    }

    async function shove() {
        attempts += 1;
        mood = attempts >= 6 ? "angry" : attempts >= 4 ? "squint" : "curious";

        if (attempts === 1) {
            await wait(260);
            await paw.set(RAISED, { duration: 260, easing: cubicOut });
            for (let pat = 0; pat < 2; pat++) {
                await paw.set(TOUCH, { duration: 130, easing: cubicInOut });
                await paw.set(RAISED, { duration: 150, easing: cubicInOut });
            }
            await wait(140);
        } else if (mood !== "angry") {
            await wait(mood === "squint" ? 320 : 80);
            await paw.set(RAISED, { duration: 160, easing: cubicOut });
        }
        await paw.set(TOUCH, { duration: 90, easing: cubicIn });

        lightMode = false;
        void body.set({ x: -3, lean: -4 }, { duration: 220, easing: cubicInOut });
        await paw.set(PUSHED, { duration: 220, easing: cubicInOut });

        if (mood === "angry") {
            hiss = true;
            await wait(1500);
            hiss = false;
        } else if (attempts > 1) {
            for (const y of [12, 16, 12, 14]) await paw.set({ ...PUSHED, y }, { duration: 90, easing: cubicInOut });
        } else {
            await wait(200);
        }

        void body.set(HERE, { duration: 280, easing: cubicOut });
        await paw.set(TUCKED, { duration: 280, easing: cubicInOut });
        await wait(180);
    }

    onDestroy(() => clearTimeout(calmTimer));
</script>

<div class="relative">
    <Toggle bind:checked={lightMode} onCheckedChange={swat} label="Light mode" />

    {#if hiss}
        <span
            class="pointer-events-none absolute right-6 bottom-full mb-1.5 rounded-md bg-taupe-50 px-1.5 py-0.5 text-[10px] font-bold text-red-600"
            transition:fade={{ duration: 120 }}
        >
            hiss!
        </span>
    {/if}

    {#if busy}
        <svg
            viewBox="0 0 48 28"
            class="pointer-events-none absolute inset-0 h-7 w-12 overflow-visible"
            fill="none"
            stroke-linecap="round"
            stroke-linejoin="round"
            xmlns="http://www.w3.org/2000/svg"
            aria-hidden="true"
        >
            <g transform="translate({body.current.x} 0) rotate({body.current.lean} 76 28)">
                <path d="M52 28 C48.5 17 52 5 62 3 H96 V28 Z" fill="#f59e42" stroke="#9a4d12" />
                <path d="M53.6 25 C52 16 54 9.5 58 9 C62.5 10 62.5 21 59 25.5 Z" fill="#fff7ed" />
                <path d="M69 28 q-1.5 -4 .5 -8 M75 28 q-1.5 -4 .5 -8" stroke="#c2621b" stroke-width="1.6" />
                <path d="M50.5 28 C50 24 60 24 60.5 28 Z" fill="#fff7ed" stroke="#9a4d12" />

                <path d={arm} stroke="#9a4d12" stroke-width="9" stroke-linecap="butt" />
                <path d={arm} stroke="#f59e42" stroke-width="7" />
                <path d={arm} pathLength="100" stroke="#c2621b" stroke-width="7" stroke-linecap="butt" stroke-dasharray="0 28 7 13 7 100" />
                <g transform="translate({paw.current.x} {paw.current.y}) rotate({paw.current.tilt})">
                    {#if mood === "angry"}
                        <path d="M-4.6 -2.6 l-2.8 -.6 l2.4 1.9 Z M-5.2 -.6 l-2.8 .6 l2.8 .6 Z M-4.6 2.6 l-2.8 .6 l2.4 -1.9 Z" class="fill-taupe-50" />
                    {/if}
                    <path d="M3.6 -4.2 C-1 -5.6 -5.4 -4 -5.5 0 C-5.4 4 -1 5.6 3.6 4.2 C5 2.6 5 -2.6 3.6 -4.2 Z" fill="#fff7ed" stroke="#9a4d12" />
                    <path d="M-5 -1.6 h2.3 M-5 1.6 h2.3" stroke="#b08968" stroke-width=".9" />
                </g>

                <g transform="translate(61 -7) rotate(-6)">
                    <g transform={mood === "angry" ? "rotate(-26 -9 -7)" : undefined}>
                        <path d="M-13 -4 C-14 -10 -13 -15.5 -11.5 -16.5 C-9 -16 -5 -13 -3 -10 Z" fill="#f59e42" stroke="#9a4d12" />
                        <path d="M-11 -8 C-11.4 -11 -11 -13 -10.6 -13.6 C-9 -12.8 -7.4 -11.4 -6.4 -10 Z" fill="#f4a7b9" />
                    </g>
                    <g transform={mood === "angry" ? "rotate(26 9 -7)" : undefined}>
                        <path d="M13 -4 C14 -10 13 -15.5 11.5 -16.5 C9 -16 5 -13 3 -10 Z" fill="#f59e42" stroke="#9a4d12" />
                        <path d="M11 -8 C11.4 -11 11 -13 10.6 -13.6 C9 -12.8 7.4 -11.4 6.4 -10 Z" fill="#f4a7b9" />
                    </g>
                    <path
                        d="M0 -11.5 C9 -11.5 14.5 -6.5 14.5 0 C14.5 7 8.5 10.5 0 10.5 C-8.5 10.5 -14.5 7 -14.5 0 C-14.5 -6.5 -9 -11.5 0 -11.5 Z"
                        fill="#f59e42"
                        stroke="#9a4d12"
                    />
                    <path d="M-3 -10 q.6 2.4 0 4 M0 -10.4 q.6 3 0 5 M3 -10 q.6 2.4 0 4" stroke="#c2621b" stroke-width="1.4" />
                    <ellipse cx="-1" cy="5.6" rx="5.4" ry="3.8" fill="#fff7ed" />
                    <ellipse cx="-9.8" cy="4.4" rx="2.1" ry="1.3" fill="#f4a7b9" />
                    <ellipse cx="7.8" cy="4.4" rx="2.1" ry="1.3" fill="#f4a7b9" />
                    {#if mood === "angry"}
                        <circle cx="-6.6" cy="0" r="2.7" fill="#d9f99d" />
                        <circle cx="4.6" cy="0" r="2.7" fill="#d9f99d" />
                        <path d="M-7 -1.8 v3.6 M4.2 -1.8 v3.6" class="stroke-taupe-900" stroke-width="1.2" />
                        <path d="M-10.4 -4.4 L-4 -2 M8.4 -4.4 L2 -2" stroke="#3b1d0d" stroke-width="1.6" />
                    {:else if mood === "squint"}
                        <path d="M-9.2 .6 Q-6.6 -1.4 -4 .6 M2 .6 Q4.6 -1.4 7.2 .6" class="stroke-taupe-900" stroke-width="1.6" />
                    {:else}
                        <circle cx="-6.6" cy="0" r="2.8" class="fill-taupe-900" />
                        <circle cx="4.6" cy="0" r="2.8" class="fill-taupe-900" />
                        <circle cx="-7.5" cy="-.9" r="1" fill="#fff" />
                        <circle cx="3.7" cy="-.9" r="1" fill="#fff" />
                    {/if}
                    <path d="M-2.2 3 h2.4 l-1.2 1.4 Z" fill="#e8798f" />
                    {#if hiss}
                        <path d="M-3.6 5.6 Q-1 4.6 1.6 5.6 Q1.4 9 -1 9 Q-3.4 9 -3.6 5.6 Z" fill="#7f1d1d" />
                        <path d="M-2.8 5.4 l.6 1.5 l.6 -1.6 Z M-.4 5.3 l.6 1.6 l.6 -1.5 Z" fill="#fff" />
                    {:else}
                        <path d="M-1 4.6 q-1 1.9 -2.6 1 M-1 4.6 q1 1.9 2.6 1" stroke="#3b1d0d" stroke-width=".9" />
                    {/if}
                    <path d="M-11 6.6 l-5 .4 M-10.6 8.2 l-4.4 1.8 M9.4 6.6 l5 .4" stroke="#fde7d0" stroke-width=".7" />
                </g>
            </g>
        </svg>
    {/if}
</div>
