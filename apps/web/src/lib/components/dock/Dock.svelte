<script lang="ts">
    import Spinner from "#lib/components/ui/Spinner.svelte";
    import { TONE } from "#lib/components/ui/tones.js";
    import { cn } from "#lib/utils.js";
    import type { Component } from "svelte";
    import type { Attachment } from "svelte/attachments";
    import { fade } from "svelte/transition";
    import SolarCheckCircle from "~icons/solar/check-circle-bold-duotone";
    import SolarDangerCircle from "~icons/solar/danger-circle-bold-duotone";
    import SolarDangerTriangle from "~icons/solar/danger-triangle-bold-duotone";
    import SolarIncognito from "~icons/solar/incognito-bold-duotone";
    import SolarInfoCircle from "~icons/solar/info-circle-bold-duotone";
    import { dock, type Notice, type Tone } from "./dock.svelte";
    import { dim, liquid } from "./liquid";
    import { Spring, type Feel } from "./spring.svelte";

    let { surface = null, framed = false, hushed = false }: { surface?: string | null; framed?: boolean; hushed?: boolean } = $props();

    const SWIPE_AWAY = 24;
    const FLICK = 0.4;
    const RISE: Feel = { response: 0.45, damping: 0.74 };
    const SINK: Feel = { response: 0.4, damping: 1 };
    const MORPH: Feel = { response: 0.4, damping: 0.8 };
    const LOOK: Record<Exclude<Tone, "loading">, { icon: Component; class: string } | null> = {
        success: { icon: SolarCheckCircle, class: TONE.green },
        info: { icon: SolarInfoCircle, class: TONE.blue },
        warning: { icon: SolarDangerTriangle, class: TONE.amber },
        error: { icon: SolarDangerCircle, class: TONE.red },
        impersonation: { icon: SolarIncognito, class: TONE.amber },
        neutral: null,
    };
    const RING = 2 * Math.PI * 16;
    const SURFACE_CORNER = 32;

    const view = $derived(dock.at(surface));
    const current = $derived(hushed ? null : view.current);
    let room = $state(0);
    let held = $state(false);
    let hidden = $state(false);
    let drag = $state(0);
    let acting = $state(false);

    const width = new Spring(0.1);
    const height = new Spring(0.1);
    const rise = new Spring(0.001);

    const shown = $derived(height.current && Math.max(rise.current - drag / height.current, 0));
    const shape = $derived(liquid({ width: width.current, height: height.current }, shown, surface ? room - SURFACE_CORNER * 2 : room));

    const look = $derived(dim(shown));

    const open = $derived(!!current);
    const settle = () => rise.to(open ? 1 : 0, open ? RISE : SINK);
    $effect(settle);

    const measure: Attachment<HTMLElement> = (node) => {
        const observer = new ResizeObserver(() => {
            if (rise.current < 0.05) {
                width.jump(node.offsetWidth);
                height.jump(node.offsetHeight);
            } else {
                width.to(node.offsetWidth, MORPH);
                height.to(node.offsetHeight, MORPH);
            }
        });
        observer.observe(node);
        return () => observer.disconnect();
    };

    $effect(() => {
        const notice = current;
        if (!notice?.duration || held || hidden) return;
        const timer = setTimeout(() => dock.dismiss(notice.id), notice.duration);
        return () => clearTimeout(timer);
    });

    const swipe: Attachment<HTMLElement> = (node) => {
        let start: number | null = null;
        let last = { y: 0, at: 0 };
        let speed: number | null = null;
        const down = (event: PointerEvent) => {
            if (event.button !== 0 || current?.duration == null || (event.target as Element).closest("button")) return;
            // Or the drawer underneath starts dragging too.
            event.stopPropagation();
            start = event.clientY;
            last = { y: event.clientY, at: event.timeStamp };
            speed = null;
            node.setPointerCapture(event.pointerId);
        };
        const move = (event: PointerEvent) => {
            if (start === null) return;
            drag = Math.max(0, event.clientY - start);
            const passed = event.timeStamp - last.at;
            if (passed <= 0) return;
            const now = (event.clientY - last.y) / passed;
            speed = speed === null ? now : speed * 0.3 + now * 0.7;
            last = { y: event.clientY, at: event.timeStamp };
        };
        const up = (event: PointerEvent) => {
            if (start === null) return;
            start = null;
            const flung = drag === 0 || event.timeStamp - last.at > 80 ? 0 : (speed ?? 0);
            const away = drag > SWIPE_AWAY || (drag > 4 && flung > FLICK);
            rise.jump(shown, height.current && (-flung * 1000) / height.current);
            drag = 0;
            if (away && current) dock.dismiss(current.id);
            // Not left to the effect, as another notice may be waiting and `open` never changes.
            settle();
        };
        node.addEventListener("pointerdown", down);
        node.addEventListener("pointermove", move);
        node.addEventListener("pointerup", up);
        node.addEventListener("pointercancel", up);
        return () => {
            node.removeEventListener("pointerdown", down);
            node.removeEventListener("pointermove", move);
            node.removeEventListener("pointerup", up);
            node.removeEventListener("pointercancel", up);
        };
    };

    // On its own a notice comes and goes with the island, and only fades to make way for another.
    const enter = (node: Element) => fade(node, rise.current < 0.05 ? { duration: 0 } : { duration: 200, delay: 60 });
    const leave = (node: HTMLElement) => {
        if (open) return fade(node, { duration: 120 });
        node.style.transition = "opacity 120ms";
        return { duration: 450, tick: () => open && (node.style.opacity = "0") };
    };

    async function act(notice: Notice) {
        acting = true;
        try {
            await notice.action?.onClick();
        } finally {
            acting = false;
            if (notice.duration !== null) dock.dismiss(notice.id);
        }
    }
</script>

<svelte:document onvisibilitychange={() => (hidden = document.hidden)} />

{#snippet tile(notice: Notice)}
    {const look = $derived(notice.tone === "loading" ? null : LOOK[notice.tone])}
    {const badge = $derived(notice.repeats > 1 ? `×${notice.repeats}` : view.waiting ? `+${view.waiting}` : "")}
    {#if look || notice.tone === "loading"}
        <div class="relative size-10 shrink-0">
            {#if notice.tone === "loading" && notice.progress !== undefined}
                <svg viewBox="0 0 40 40" fill="none" class="size-10 -rotate-90" aria-hidden="true">
                    <circle cx="20" cy="20" r="16" class="stroke-taupe-700" stroke-width="4" />
                    <circle
                        cx="20"
                        cy="20"
                        r="16"
                        class="stroke-yellow-400 transition-[stroke-dashoffset] duration-500 ease-smooth"
                        stroke-width="4"
                        stroke-linecap="round"
                        stroke-dasharray={RING}
                        stroke-dashoffset={RING * (1 - Math.min(Math.max(notice.progress, 0), 1))}
                    />
                </svg>
            {:else if notice.tone === "loading"}
                <div class="grid size-10 place-items-center rounded-2xl bg-taupe-800 squircle"><Spinner class="size-5 text-yellow-400" /></div>
            {:else if look}
                <div class={cn("grid size-10 place-items-center rounded-2xl squircle", look.class)}><look.icon class="size-6" /></div>
            {/if}
            {#if badge}
                <span
                    class="absolute -top-1 -right-1.5 rounded-full bg-taupe-700 px-1.5 text-[0.625rem] leading-4 font-semibold text-taupe-50 tabular-nums"
                >
                    {badge}
                </span>
            {/if}
        </div>
    {/if}
{/snippet}

<!-- Always 1px past the edge: the page can end on half a pixel, and a sliver of it would show underneath. -->
<div
    class={cn(
        "@container pointer-events-none inset-x-0 flex justify-center font-rubik [clip-path:inset(-100vh_-100vw_0)]",
        surface ? "absolute bottom-[calc(100%-1px)]" : framed ? "absolute" : "fixed -bottom-px z-10000",
    )}
    bind:clientWidth={room}
    style:bottom={framed ? `${dock.lift - 1}px` : undefined}
>
    <div
        class={cn("relative shrink-0 touch-none overflow-hidden bg-taupe-900", current && "pointer-events-auto")}
        style:width="{shape.width}px"
        style:height="{shape.height}px"
        style:clip-path="path('{shape.path}')"
        aria-live="polite"
        role="status"
        onpointerenter={(event) => event.pointerType === "mouse" && (held = true)}
        onpointerleave={() => (held = false)}
        onfocusin={() => (held = true)}
        onfocusout={() => queueMicrotask(() => (held = false))}
        {@attach swipe}
    >
        <!-- Out here, as a notice on its way out no longer updates its own styles. -->
        <div
            class="absolute inset-0 grid justify-items-center"
            style:translate="0 {Math.max(height.current - shape.rose, 0)}px"
            style:opacity={look.opacity}
            style:scale={look.scale}
            style:transform-origin="50% {shape.height - height.current}px"
        >
            <!-- An each, as a transition two blocks deep is skipped and the notice would vanish at once. -->
            {#each current ? [current] : [] as notice (`${notice.id}-${notice.order}`)}
                <div
                    class={cn(
                        "absolute bottom-0 flex w-max items-center gap-3 py-3 pr-5 pl-3.5 text-taupe-50 not-has-[.size-10]:pl-5",
                        surface ? "max-w-[min(28rem,100cqw-7rem)]" : "max-w-[min(28rem,100cqw-4.5rem)]",
                        !surface && !framed && "pb-[calc(0.75rem+env(safe-area-inset-bottom))]",
                    )}
                    role={notice.tone === "error" ? "alert" : undefined}
                    in:enter
                    out:leave
                    {@attach measure}
                >
                    {@render tile(notice)}
                    <div class="flex min-w-0 flex-col">
                        <span class="line-clamp-2 text-sm leading-snug font-medium">{notice.title}</span>
                        {#if notice.description}
                            <span class="line-clamp-2 text-xs text-taupe-300">{notice.description}</span>
                        {/if}
                    </div>
                    {#if notice.action}
                        <button
                            type="button"
                            disabled={acting}
                            class="tap -mr-1.5 ml-1 h-8 shrink-0 rounded-xl bg-taupe-700 px-3 text-xs font-semibold text-taupe-50 outline-none squircle hover:bg-taupe-600 focus-visible:ring-2 focus-visible:ring-taupe-400/70 disabled:opacity-50"
                            onclick={() => act(notice)}
                        >
                            {notice.action?.label}
                        </button>
                    {/if}
                </div>
            {/each}
        </div>
    </div>
</div>
