<script lang="ts">
    import { authClient } from "#lib/auth.js";
    import ConfirmationDialog from "#lib/components/ui/ConfirmationDialog.svelte";
    import { OPTION } from "#lib/components/ui/popup.js";
    import { cn } from "#lib/utils.js";
    import { clearSiteCache } from "#lib/utils/cache.js";
    import { NAV_LINKS } from "#lib/utils/links.js";
    import { overlayScrollbar } from "#lib/utils/overlayScrollbar.js";
    import { storage } from "#lib/utils/storage.svelte.js";
    import { goto } from "$app/navigation";
    import { page } from "$app/state";
    import { createListCollection } from "@ark-ui/svelte/collection";
    import { Dialog } from "@ark-ui/svelte/dialog";
    import { Listbox } from "@ark-ui/svelte/listbox";
    import { Portal } from "@ark-ui/svelte/portal";
    import type { Component } from "svelte";
    import SolarExit from "~icons/solar/exit-bold-duotone";
    import SolarFlag from "~icons/solar/flag-bold-duotone";
    import SolarFullScreen from "~icons/solar/full-screen-bold-duotone";
    import SolarGlobal from "~icons/solar/global-bold-duotone";
    import SolarHomeSmile from "~icons/solar/home-smile-bold-duotone";
    import SolarMagnifer from "~icons/solar/magnifer-linear";
    import SolarSnowflake from "~icons/solar/snowflake-bold-duotone";
    import SolarTrashBinTrash from "~icons/solar/trash-bin-trash-bold-duotone";
    import SolarUserRounded from "~icons/solar/user-rounded-bold-duotone";
    import { canFullscreen, signOut, toggleFullscreen } from "./account";
    import { commandPalette } from "./commandPalette.svelte";
    import type { NavigationLink } from "./nav";

    type Command = { id: string; label: string; group: string; icon: Component; hint?: string; run: () => unknown };

    const session = authClient.useSession();
    let query = $state("");
    let highlighted = $state<string | null>(null);
    let confirmClear = $state(false);

    const open = (url: string) => window.open(url, "_blank", "noopener");
    const TAG = /^#?[0289PYLQGRJCUV]{3,12}$/i;
    const inGame = (action: "OpenPlayerProfile" | "OpenClanProfile", tag: string) =>
        `https://link.clashofclans.com/en?action=${action}&tag=${encodeURIComponent(tag)}`;

    const commands = $derived.by<Command[]>(() => {
        const data = page.data as { dashboardLinks?: NavigationLink[]; adminLinks?: NavigationLink[] };
        const signedIn = !!$session.data?.user;
        const pages = (links: NavigationLink[] = [], group: string): Command[] =>
            links.map((l) => ({ id: l.href, label: l.name, group, icon: l.activeIcon, hint: l.description, run: () => goto(l.href) }));

        return [
            ...pages(data.dashboardLinks, "Dashboard"),
            ...(!data.dashboardLinks && signedIn
                ? [{ id: "/dashboard", label: "Dashboard", group: "Dashboard", icon: SolarHomeSmile, run: () => goto("/dashboard") }]
                : []),
            ...pages(data.adminLinks, "Admin"),
            ...NAV_LINKS.map((l) => ({ id: `site:${l.href}`, label: l.name, group: "Site", icon: SolarGlobal, run: () => goto(l.href) })),
            {
                id: "snow",
                label: storage.snowfall ? "Turn snowfall off" : "Turn snowfall on",
                group: "Actions",
                icon: SolarSnowflake,
                run: () => (storage.snowfall = !storage.snowfall),
            },
            ...(canFullscreen()
                ? [{ id: "fullscreen", label: "Toggle fullscreen", group: "Actions", icon: SolarFullScreen, run: toggleFullscreen }]
                : []),
            { id: "cache", label: "Clear site cache", group: "Actions", icon: SolarTrashBinTrash, run: () => (confirmClear = true) },
            ...(signedIn ? [{ id: "sign-out", label: "Sign out", group: "Actions", icon: SolarExit, run: signOut }] : []),
        ];
    });

    const results = $derived.by<Command[]>(() => {
        const q = query.trim();
        const terms = q.toLowerCase().split(/\s+/).filter(Boolean);
        const found = commands.filter((c) => terms.every((t) => `${c.group} ${c.label} ${c.hint ?? ""}`.toLowerCase().includes(t)));
        if (!TAG.test(q)) return found;
        const tag = `#${q.replace(/^#/, "").toUpperCase()}`;
        return [
            {
                id: "player",
                label: `Open player ${tag}`,
                group: "In game",
                icon: SolarUserRounded,
                run: () => open(inGame("OpenPlayerProfile", tag)),
            },
            { id: "clan", label: `Open clan ${tag}`, group: "In game", icon: SolarFlag, run: () => open(inGame("OpenClanProfile", tag)) },
            ...found,
        ];
    });
    const groups = $derived([...Map.groupBy(results, (c) => c.group)]);
    const collection = $derived(createListCollection({ items: results, itemToString: (c) => c.label, itemToValue: (c) => c.id }));

    $effect(() => {
        highlighted = results[0]?.id ?? null;
    });

    function run(id: string | undefined) {
        const command = results.find((c) => c.id === id);
        if (!command) return;
        commandPalette.isOpen = false;
        void command.run();
    }

    function onKeydown(event: KeyboardEvent) {
        if (event.key.toLowerCase() !== "k" || !(event.metaKey || event.ctrlKey) || event.altKey || event.shiftKey) return;
        event.preventDefault();
        commandPalette.isOpen = !commandPalette.isOpen;
    }
</script>

<svelte:window onkeydown={onKeydown} />

<Dialog.Root bind:open={commandPalette.isOpen} onExitComplete={() => (query = "")} lazyMount unmountOnExit>
    <Portal>
        <Dialog.Backdrop
            class="pointer-events-auto fixed inset-0 z-9999 bg-taupe-950/70 duration-200 data-[state=closed]:pointer-events-none data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:animate-in data-[state=open]:fade-in-0"
        />
        <Dialog.Positioner class="fixed inset-0 z-9999 flex items-start justify-center p-4 pt-[12dvh] font-rubik">
            <Dialog.Content
                aria-label="Search"
                class="flex w-full max-w-xl flex-col overflow-hidden rounded-4xl bg-taupe-900 text-taupe-50 shadow-2xl shadow-black/50 outline-none squircle data-[state=closed]:animate-out data-[state=closed]:duration-150 data-[state=closed]:fade-out-0 data-[state=open]:animate-in data-[state=open]:duration-300 data-[state=open]:ease-smooth data-[state=open]:fade-in-0 data-[state=open]:slide-in-from-top-4"
            >
                <Listbox.Root
                    {collection}
                    value={[]}
                    bind:highlightedValue={highlighted}
                    onSelect={(details) => run(details.value)}
                    class="relative flex min-h-0 flex-col"
                >
                    <label class="flex h-16 shrink-0 items-center gap-3 px-5">
                        <SolarMagnifer class="size-5.5 shrink-0 text-taupe-400" />
                        <Listbox.Input
                            autoHighlight
                            placeholder="Search pages, actions or a #TAG"
                            value={query}
                            oninput={(event) => (query = (event.currentTarget as HTMLInputElement).value)}
                            class="h-full w-full border-0 bg-transparent p-0 text-base text-taupe-50 shadow-none outline-none placeholder:text-taupe-500 focus:ring-0"
                        />
                    </label>
                    <Listbox.Content
                        {@attach overlayScrollbar}
                        class="max-h-[min(26rem,60dvh)] overflow-y-auto overscroll-contain px-2 pb-2 outline-none"
                    >
                        {#each groups as [name, items] (name)}
                            <Listbox.ItemGroup id={name}>
                                <Listbox.ItemGroupLabel class="px-3 pt-2 pb-1 text-xs font-medium text-taupe-500">{name}</Listbox.ItemGroupLabel>
                                {#each items as item (item.id)}
                                    <Listbox.Item {item} highlightOnHover class={cn(OPTION, "squircle data-highlighted:bg-taupe-800")}>
                                        <item.icon class="size-5 shrink-0 text-taupe-400" />
                                        <Listbox.ItemText class="shrink-0">{item.label}</Listbox.ItemText>
                                        {#if item.hint}
                                            <span class="ml-auto truncate pl-4 text-xs text-taupe-500">{item.hint}</span>
                                        {/if}
                                    </Listbox.Item>
                                {/each}
                            </Listbox.ItemGroup>
                        {:else}
                            <p class="px-3 py-6 text-center text-sm text-taupe-400">Nothing matches “{query}”</p>
                        {/each}
                    </Listbox.Content>
                </Listbox.Root>
            </Dialog.Content>
        </Dialog.Positioner>
    </Portal>
</Dialog.Root>

<ConfirmationDialog
    bind:open={confirmClear}
    title="Clear site cache"
    description="This clears everything the site saved in this browser and reloads it. You may need to log back in."
    confirmText="Clear cache"
    tone="danger"
    onConfirm={clearSiteCache}
/>
