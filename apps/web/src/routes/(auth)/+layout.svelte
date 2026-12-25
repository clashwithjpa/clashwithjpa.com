<script lang="ts">
    import logo from "#lib/assets/logo.avif?w=80&format=avif&enhanced";
    import { authClient } from "#lib/auth.js";
    import Dock from "#lib/components/dock/Dock.svelte";
    import { stopImpersonating } from "#lib/components/shell/account.js";
    import { commandPalette } from "#lib/components/shell/commandPalette.svelte.js";
    import { groupLinks } from "#lib/components/shell/nav.js";
    import NavList from "#lib/components/shell/NavList.svelte";
    import PanelStack from "#lib/components/shell/PanelStack.svelte";
    import ProfileMenu from "#lib/components/shell/ProfileMenu.svelte";
    import ResizeHandle from "#lib/components/shell/ResizeHandle.svelte";
    import { MAX_STACK, sidePanel } from "#lib/components/shell/sidePanel.svelte.js";
    import Button from "#lib/components/ui/Button.svelte";
    import Drawer from "#lib/components/ui/mobile/Drawer.svelte";
    import TipLayer from "#lib/components/ui/TipLayer.svelte";
    import { cn } from "#lib/utils.js";
    import { dragToScroll } from "#lib/utils/dragToScroll.js";
    import { edgeFade } from "#lib/utils/edgeFade.js";
    import { glide, glideText } from "#lib/utils/glide.js";
    import { trackScrollbars } from "#lib/utils/scrollbars.js";
    import { PANEL_WIDTH, storage } from "#lib/utils/storage.svelte.js";
    import { compact } from "#lib/utils/viewport.svelte.js";
    import { onNavigate } from "$app/navigation";
    import { page } from "$app/state";
    import { untrack } from "svelte";
    import { cubicOut } from "svelte/easing";
    import { prefersReducedMotion } from "svelte/motion";
    import { fly } from "svelte/transition";
    import SolarIncognito from "~icons/solar/incognito-bold-duotone";
    import SolarMagnifer from "~icons/solar/magnifer-linear";
    import SolarSidebarMinimalistic from "~icons/solar/sidebar-minimalistic-linear";
    import SolarTransferHorizontal from "~icons/solar/transfer-horizontal-bold-duotone";
    import type { LayoutProps } from "./$types";

    let { children, data }: LayoutProps = $props();
    const session = authClient.useSession();

    const inAdmin = $derived(page.url.pathname.startsWith("/admin"));
    const links = $derived(inAdmin ? data.adminLinks : data.dashboardLinks);
    const other = $derived(inAdmin ? { name: "Dashboard", href: "/dashboard" } : data.adminLinks.length ? { name: "Admin", href: "/admin" } : null);
    const layout = $derived(page.data.layout);
    // A closing drawer still shows what it had, or it would go blank on its way down.
    let drawerViews = $state.raw(sidePanel.stack);
    $effect.pre(() => {
        const open = sidePanel.stack;
        untrack(() => (drawerViews = [...open, ...drawerViews.slice(open.length)]));
    });
    const impersonated = $derived(!!$session.data?.session?.impersonatedBy);

    let stopping = $state(false);

    // Gives shared components the app look. The public pages must never get it.
    $effect.pre(() => {
        document.documentElement.dataset.app = "";
        const stopTracking = trackScrollbars();
        return () => {
            stopTracking();
            delete document.documentElement.dataset.app;
        };
    });

    // One scroller is shared by every page, so a new page would otherwise open at the old page's offset.
    let scroller = $state<HTMLDivElement | null>(null);
    $effect(() => {
        void page.url.pathname;
        if (scroller) scroller.scrollTop = 0;
    });

    onNavigate(({ shallow }) => {
        if (shallow) return;
        sidePanel.closeFrom(0);
    });

    let frame = $state<HTMLElement>();
    let panelWidth = $state(storage.panelWidth);
    const panels = $derived(compact.current ? [] : sidePanel.stack);
    const motion = (duration: number) => ({ duration: prefersReducedMotion.current ? 0 : duration, easing: cubicOut });

    let sidebar = $state<HTMLElement | null>(null);
    let bar = $state<HTMLElement | null>(null);
    $effect(() => {
        void page.url.pathname;
        bar?.querySelector("[aria-current='page']")?.scrollIntoView({ inline: "center", block: "nearest" });
    });

    const BAR_ITEM =
        "tap flex min-w-17 shrink-0 flex-col items-center gap-0.5 rounded-2xl px-2 py-1.5 text-[0.6875rem]/4 font-medium whitespace-nowrap outline-none focus-visible:ring-2 focus-visible:ring-taupe-400/70 focus-visible:ring-inset";

    async function stop() {
        stopping = true;
        await stopImpersonating($session.refetch).finally(() => (stopping = false));
    }
</script>

{#snippet search(expanded: boolean)}
    <button
        type="button"
        class={cn(
            "tap flex h-11 items-center gap-3 rounded-2xl text-sm text-taupe-400 outline-none hover:bg-taupe-800 hover:text-taupe-50 focus-visible:ring-2 focus-visible:ring-taupe-400/70",
            expanded ? "bg-taupe-800/60 px-3.5" : "w-18 justify-center",
        )}
        aria-label="Search"
        aria-keyshortcuts="Control+K Meta+K"
        onclick={() => (commandPalette.isOpen = true)}
    >
        <SolarMagnifer class="size-5.5 shrink-0" data-glide />
        <span class={glideText(expanded)} data-glide>Search</span>
        <kbd class={cn("ml-auto font-rubik text-xs whitespace-nowrap text-taupe-500 pointer-coarse:hidden", glideText(expanded))} data-glide>
            {navigator.platform.startsWith("Mac") ? "⌘K" : "Ctrl K"}
        </kbd>
    </button>
{/snippet}

{#snippet nav()}
    {const expanded = $derived(storage.navExpanded)}
    <nav
        bind:this={sidebar}
        class={cn(
            "min-h-0 shrink-0 overflow-clip transition-[width] duration-350 ease-smooth motion-reduce:transition-none",
            expanded ? "w-60" : "w-24",
        )}
        aria-label={inAdmin ? "Admin" : "Dashboard"}
    >
        <div class="flex h-full w-60 flex-col gap-3 p-3">
            <div class={cn("flex items-center", expanded ? "justify-between pl-2" : "w-18 flex-col gap-2")}>
                <a
                    href="/"
                    class="flex items-center gap-2.5 rounded-2xl outline-none focus-visible:ring-2 focus-visible:ring-taupe-400/70"
                    aria-label="Clash With JPA, back to the site"
                >
                    <enhanced:img src={logo} alt="" class="size-9 object-contain" data-glide />
                    <span class={cn("font-semibold", glideText(expanded))} data-glide>{inAdmin ? "Admin" : "Dashboard"}</span>
                </a>
                <Button
                    variant="ghost"
                    size="icon"
                    aria-label={expanded ? "Collapse sidebar" : "Expand sidebar"}
                    aria-expanded={expanded}
                    data-glide
                    onclick={() => glide(sidebar, () => (storage.navExpanded = !expanded))}
                >
                    <SolarSidebarMinimalistic />
                </Button>
            </div>
            {@render search(expanded)}
            <div {@attach edgeFade} class="edge-fade min-h-0 flex-1 scrollbar-none overflow-y-auto py-1">
                <NavList {links} {expanded} />
            </div>
            {#if other}
                <Button
                    variant="ghost"
                    href={other.href}
                    class={expanded ? "h-11 justify-start gap-3 px-3.5" : "h-auto w-18 flex-col gap-1 px-1 py-2 text-[0.6875rem] leading-tight"}
                >
                    <SolarTransferHorizontal class="size-5.5 shrink-0" data-glide />
                    <span data-glide>{expanded ? `Go to ${other.name.toLowerCase()}` : other.name}</span>
                </Button>
            {/if}
            <ProfileMenu {expanded} />
        </div>
    </nav>
{/snippet}

{#snippet bottomNav()}
    <nav class="relative -mt-px shrink-0 bg-taupe-900 pb-[env(safe-area-inset-bottom)]" aria-label={inAdmin ? "Admin" : "Dashboard"}>
        <div
            bind:this={bar}
            {@attach dragToScroll}
            {@attach edgeFade}
            class="edge-fade scrollbar-none overflow-x-auto overscroll-x-contain select-none"
        >
            <div class="flex w-max min-w-full items-center justify-evenly gap-1 px-3 py-1.5">
                <button type="button" class={cn(BAR_ITEM, "text-taupe-400")} onclick={() => (commandPalette.isOpen = true)}>
                    <SolarMagnifer class="size-6 shrink-0" />
                    Search
                </button>
                {#each groupLinks(links) as group (group.name)}
                    <span class="h-6 w-px shrink-0 bg-taupe-800" aria-hidden="true"></span>
                    {#each group.items as link (link.href)}
                        {const active = $derived(page.url.pathname === link.href)}
                        {const LinkIcon = $derived(active ? link.activeIcon : link.icon)}
                        <a
                            href={link.href}
                            aria-current={active ? "page" : undefined}
                            class={cn(
                                BAR_ITEM,
                                active ? "bg-taupe-700/70 text-taupe-50" : "text-taupe-400 hover:bg-taupe-800/80 hover:text-taupe-50",
                            )}
                        >
                            <LinkIcon class="size-6 shrink-0" />
                            {link.short ?? link.name}
                        </a>
                    {/each}
                {/each}
                <span class="h-6 w-px shrink-0 bg-taupe-800" aria-hidden="true"></span>
                {#if other}
                    <a href={other.href} class={cn(BAR_ITEM, "text-taupe-400")}>
                        <SolarTransferHorizontal class="size-6 shrink-0" />
                        {other.name}
                    </a>
                {/if}
                <ProfileMenu class={cn(BAR_ITEM, "text-taupe-400")} />
            </div>
        </div>
    </nav>
{/snippet}

<TipLayer />

<!-- Has to come before the page, or it covers the page's dialogs. -->
{#if compact.current}
    {#each { length: MAX_STACK }, depth (depth)}
        {const view = $derived(drawerViews[depth])}
        <!-- Going to desktop size unmounts these, and Ark then reports the nested ones as closed. -->
        <Drawer
            bind:open={() => sidePanel.stack.length > depth, (open) => !open && compact.current && sidePanel.closeFrom(depth)}
            title={view?.title}
            description={view?.description}
            lead={view?.lead}
            sub={view?.sub}
            steady
        >
            {@render view?.content()}
        </Drawer>
    {/each}
{/if}

<div class="flex h-dvh flex-col overflow-hidden bg-taupe-900 text-taupe-50 lg:flex-row">
    {#if !compact.current}{@render nav()}{/if}

    <div class={cn("flex min-h-0 min-w-0 flex-1 flex-col lg:py-2", !panels.length && "lg:pr-2")}>
        {#if impersonated}
            <div class="flex shrink-0 items-center gap-3 px-4 py-2 text-sm lg:pt-0" role="status">
                <SolarIncognito class="size-5 shrink-0 text-amber-400" />
                <span class="min-w-0 truncate text-taupe-200">
                    Viewing as <strong class="font-semibold text-taupe-50">{$session.data?.user.name}</strong>
                </span>
                <Button variant="warning" size="sm" class="ml-auto" disabled={stopping} onclick={stop}>{stopping ? "Stopping…" : "Stop"}</Button>
            </div>
        {/if}
        <div bind:this={frame} class="relative flex min-h-0 flex-1 overflow-x-clip">
            <div class="relative min-w-0 flex-1 overflow-hidden rounded-b-3xl bg-taupe-950 lg:rounded-4xl">
                {#if $session.data}
                    <div
                        bind:this={scroller}
                        class={cn(
                            "size-full [--bar-end:1.25rem] [--bar-start:1.25rem]",
                            layout === "fill" ? "overflow-hidden" : "overflow-auto",
                            !layout && "scrollbar-gutter-stable",
                        )}
                    >
                        {#key page.url.pathname}
                            <div class={cn("page-enter", layout ? "size-full" : "p-4 lg:p-6 pointer-fine:pr-1.5 pointer-fine:lg:pr-3.5")}>
                                {@render children()}
                            </div>
                        {/key}
                    </div>
                {/if}
                <Dock framed />
            </div>

            {#if panels.length}
                <ResizeHandle
                    bind:width={panelWidth}
                    min={PANEL_WIDTH.min}
                    max={() => (frame?.clientWidth ?? 0) / 2}
                    label="Resize details panel"
                    tight={panels.length > 1}
                    onCommit={(width) => (storage.panelWidth = width)}
                    onReset={() => (storage.panelWidth = panelWidth = PANEL_WIDTH.default)}
                />
            {/if}
            {#if panels.length}
                <aside
                    class="relative isolate max-w-1/2 shrink-0 bg-taupe-900 data-leaving:absolute data-leaving:inset-y-0 data-leaving:right-0"
                    style:width="{panelWidth}px"
                    style:min-width="{PANEL_WIDTH.min}px"
                    aria-label={panels.at(-1)?.title ?? "Details"}
                    transition:fly={{ x: 24, ...motion(220) }}
                    onintrostart={(event) => delete event.currentTarget.dataset.leaving}
                    onoutrostart={(event) => (event.currentTarget.dataset.leaving = "")}
                >
                    <PanelStack {panels} width={panelWidth} />
                </aside>
            {/if}
        </div>
    </div>

    {#if compact.current}
        {@render bottomNav()}
    {/if}
</div>
