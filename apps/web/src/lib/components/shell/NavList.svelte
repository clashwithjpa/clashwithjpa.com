<script lang="ts">
    import { cn } from "#lib/utils.js";
    import { glideText } from "#lib/utils/glide.js";
    import { page } from "$app/state";
    import { groupLinks, type NavigationLink } from "./nav";

    let { links, expanded }: { links: NavigationLink[]; expanded: boolean } = $props();

    const groups = $derived(groupLinks(links));
    let list = $state<HTMLElement | null>(null);
    let mark = $state<{ top: number; width: number; height: number } | null>(null);
    let settled = $state(false);

    $effect(() => {
        void page.url.pathname;
        void links;
        if (!list) return;
        const el = list;
        const measure = () => {
            const active = el.querySelector<HTMLElement>("[aria-current='page']");
            mark = active ? { top: active.offsetTop, width: active.offsetWidth, height: active.offsetHeight } : null;
        };
        measure();
        const observer = new ResizeObserver(measure);
        observer.observe(el);
        const frame = requestAnimationFrame(() => (settled = true));
        return () => {
            observer.disconnect();
            cancelAnimationFrame(frame);
        };
    });
</script>

<div bind:this={list} class={cn("relative isolate flex flex-col gap-5", !expanded && "w-18")}>
    {#if mark}
        <span
            class={cn(
                "absolute top-0 left-0 -z-10 rounded-2xl bg-taupe-700/70",
                settled && "transition-[translate,width,height] duration-350 ease-smooth motion-reduce:transition-none",
            )}
            style:translate="0 {mark.top}px"
            style:width="{mark.width}px"
            style:height="{mark.height}px"
            aria-hidden="true"
        ></span>
    {/if}
    {#each groups as group (group.name)}
        <div class="flex flex-col gap-1" role="group" aria-label={group.name}>
            <span class={cn("px-3.5 pb-1 text-xs font-medium text-taupe-500", glideText(expanded))} data-glide>{group.name}</span>
            {#each group.items as link (link.href)}
                {const active = $derived(page.url.pathname === link.href)}
                {const LinkIcon = $derived(active ? link.activeIcon : link.icon)}
                <a
                    href={link.href}
                    aria-current={active ? "page" : undefined}
                    class={cn(
                        "tap flex rounded-2xl font-medium outline-none focus-visible:ring-2 focus-visible:ring-taupe-400/70",
                        expanded ? "h-11 items-center gap-3 px-3.5 text-sm" : "flex-col items-center gap-1 px-1 py-2 text-[0.6875rem] leading-tight",
                        active ? "text-taupe-50" : "text-taupe-300 hover:bg-taupe-800/80 hover:text-taupe-50",
                    )}
                >
                    <LinkIcon class="size-5.5 shrink-0" data-glide />
                    <span class="max-w-full truncate" data-glide>{expanded ? link.name : (link.short ?? link.name)}</span>
                </a>
            {/each}
        </div>
    {/each}
</div>
