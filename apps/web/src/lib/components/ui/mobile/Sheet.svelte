<script lang="ts">
    import { dim, liquidSheet } from "#lib/components/dock/liquid.js";
    import { Spring, type Feel } from "#lib/components/dock/spring.svelte.js";
    import { untrack, type Snippet } from "svelte";
    import type { Attachment } from "svelte/attachments";

    /** `above` sits on the top edge, outside the outline, and gets whether the sheet is all the way out. */
    let { above, children }: { above: Snippet<[boolean]>; children: Snippet } = $props();

    const RISE: Feel = { response: 0.45, damping: 0.8 };
    const SINK: Feel = { response: 0.34, damping: 1 };
    const GRIP: Feel = { response: 0.35, damping: 1 };

    let width = $state(0);
    let height = $state(0);
    let room = $state(0);
    let drag = $state(0);
    const rise = new Spring(0.0005);
    const grip = new Spring(0.005);

    const rose = $derived(Math.max(height * rise.current - drag, 0));
    const shape = $derived(liquidSheet({ width, height }, rose, room, grip.current));
    const look = $derived(dim(shape.at));

    // The library only tells through the attributes it sets on its content, one level up.
    const follow: Attachment<HTMLElement> = (node) => {
        const content = node.parentElement!;
        let held = false;
        let speed = 0;
        let last = 0;

        const sync = () => {
            const open = content.dataset.state === "open";
            grip.to(open && !("nestedDrawerOpen" in content.dataset) ? 1 : 0, GRIP);

            if (open && "dragging" in content.dataset) {
                const next = parseFloat(content.style.getPropertyValue("--drawer-translate-y")) || 0;
                const now = performance.now();
                if (held && next !== drag && now > last) speed = speed * 0.3 + ((next - drag) / (now - last)) * 700;
                if (!held) speed = 0;
                if (!held || next !== drag) last = now;
                held = true;
                drag = next;
                return;
            }
            if (held) {
                const stale = performance.now() - last > 80;
                rise.jump(height && rose / height, height && !stale ? -speed / height : 0);
                held = false;
                drag = 0;
            }
            rise.to(open ? 1 : 0, open ? RISE : SINK);
        };

        // Untracked, or every frame would set this up again.
        untrack(() => {
            grip.jump(1);
            sync();
        });
        const observer = new MutationObserver(sync);
        observer.observe(content, { attributes: true, attributeFilter: ["style", "data-state", "data-dragging", "data-nested-drawer-open"] });
        return () => observer.disconnect();
    };
</script>

<svelte:window bind:innerWidth={room} />

<div
    class="relative flex min-h-0 flex-1 flex-col"
    style:transform={rose === height ? undefined : `translateY(${height - rose}px)`}
    bind:clientWidth={width}
    bind:clientHeight={height}
    {@attach follow}
>
    {@render above(rose > height * 0.75)}
    <div class="isolate flex min-h-0 flex-1 flex-col" style:clip-path="path('{shape.path}')">
        <!-- Wider and taller than the sheet, for the swell at its sides and the gap a rubber-band drag opens. -->
        <div class="absolute -inset-x-44 top-0 -z-10 h-[200vh] bg-taupe-900" aria-hidden="true"></div>
        <div class="flex min-h-0 flex-1 origin-top flex-col pb-[env(safe-area-inset-bottom)]" style:opacity={look.opacity} style:scale={look.scale}>
            {@render children()}
        </div>
    </div>
</div>
