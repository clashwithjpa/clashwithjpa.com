<script lang="ts">
    import Button from "#lib/components/ui/Button.svelte";
    import { cn } from "#lib/utils.js";
    import { overlayScrollbar } from "#lib/utils/overlayScrollbar.js";
    import type { Attachment } from "svelte/attachments";
    import { cubicOut, quintOut } from "svelte/easing";
    import { prefersReducedMotion } from "svelte/motion";
    import { fade, fly } from "svelte/transition";
    import SolarArrowLeft from "~icons/solar/arrow-left-linear";
    import SolarClose from "~icons/solar/close-linear";
    import { sidePanel, type PanelView } from "./sidePanel.svelte";

    let { panels, width }: { panels: PanelView[]; width: number } = $props();

    const EDGE = 16;
    const motion = (duration: number, easing = cubicOut) => ({ duration: prefersReducedMotion.current ? 0 : duration, easing });

    const takeFocus: Attachment<HTMLElement> = (node) => {
        const before = document.activeElement;
        node.focus({ preventScroll: true });
        return () => {
            if (before instanceof HTMLElement && before.isConnected && document.activeElement === document.body)
                before.focus({ preventScroll: true });
        };
    };
</script>

{#each panels as panel, depth (depth)}
    {const behind = $derived(panels.length - 1 - depth)}
    <section
        class={cn(
            "absolute inset-y-0 right-0 origin-left overflow-hidden bg-taupe-900 transition-[scale,border-radius] duration-450 ease-smooth motion-reduce:transition-none",
            (depth > 0 || behind > 0) && "rounded-3xl",
            depth > 0 && "shadow-lg shadow-taupe-950/60",
        )}
        style:left="{depth * EDGE}px"
        style:scale={1 - Math.max(behind, 0) * 0.05}
        aria-label={panel.title}
        transition:fly={{ x: width, opacity: 1, ...motion(450, quintOut) }}
    >
        <div class="size-full" inert={behind > 0}>
            {#key panel.key}
                <!-- The old details stay underneath until the new ones have faded in over them. -->
                <div class="absolute inset-0 z-1 flex flex-col bg-taupe-900 inert:z-0" in:fade={motion(240)} out:fade={{ delay: 240, duration: 0 }}>
                    <header class="flex shrink-0 gap-3 pt-3 pr-14 pl-3" data-avatar-host>
                        {@render panel.lead?.()}
                        <div class="flex min-h-9 min-w-0 flex-1 flex-col justify-center gap-0.5">
                            {#if panel.title}
                                <h2 class="truncate text-lg/6 font-semibold">{panel.title}</h2>
                            {:else if panel.lead}
                                <div class="flex h-6 items-center"><div class="h-4.5 w-32 skeleton"></div></div>
                            {/if}
                            {#if panel.sub}
                                {@render panel.sub()}
                            {:else if panel.description}
                                <p class="text-sm text-taupe-400">{panel.description}</p>
                            {/if}
                        </div>
                    </header>
                    <div {@attach overlayScrollbar} class="min-h-0 flex-1 overflow-x-hidden overflow-y-auto px-3 pt-4 pb-3">
                        {@render panel.content()}
                    </div>
                </div>
            {/key}
            <Button
                size="icon"
                variant="ghost"
                class="absolute top-3 right-3 z-2"
                aria-label={depth ? `Back to ${panels[depth - 1]?.title ?? "the last panel"}` : "Close panel"}
                onclick={() => sidePanel.closeFrom(depth)}
                {@attach depth > 0 && takeFocus}
            >
                {#if depth}<SolarArrowLeft />{:else}<SolarClose />{/if}
            </Button>
        </div>
        {#if behind > 0}
            <button
                type="button"
                tabindex="-1"
                class="absolute inset-0 z-3 cursor-pointer bg-taupe-800/70 transition-colors duration-150 hover:bg-taupe-700/70"
                transition:fade={motion(300)}
                aria-label="Back to {panel.title ?? 'this panel'}"
                onclick={() => sidePanel.closeFrom(depth + 1)}
            ></button>
        {/if}
    </section>
{/each}
