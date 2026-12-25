<script lang="ts">
    import { authClient } from "#lib/auth.js";
    import Dock from "#lib/components/dock/Dock.svelte";
    import { dock } from "#lib/components/dock/dock.svelte.js";
    import { stopImpersonating } from "#lib/components/shell/account.js";
    import CommandPalette from "#lib/components/shell/CommandPalette.svelte";
    import Snowfall from "#lib/components/Snowfall.svelte";
    import { installRipple } from "#lib/utils/ripple.js";
    import { dev } from "$app/env";
    import { beforeNavigate } from "$app/navigation";
    import { page, updated } from "$app/state";
    import "@cartamd/plugin-anchor/default.css";
    import "@cartamd/plugin-code/default.css";
    import "@cartamd/plugin-emoji/default.css";
    import "@fontsource-variable/jetbrains-mono";
    import "@fontsource-variable/jetbrains-mono/wght-italic.css";
    import "@fontsource-variable/rubik";
    import "@fontsource-variable/rubik/wght-italic.css";
    import "carta-md/default.css";
    import "./layout.css";

    let { children } = $props();

    const session = authClient.useSession();
    const framed = $derived(!!page.route.id?.startsWith("/(auth)") && !page.error);

    $effect(() => installRipple());

    $effect(() => {
        const data = $session.data;
        if (framed || !data?.session?.impersonatedBy) return;
        const id = dock.show("impersonation", `Viewing as ${data.user.name}`, {
            id: "impersonation",
            action: { label: "Stop", onClick: () => stopImpersonating($session.refetch) },
        });
        return () => dock.dismiss(id);
    });

    // A deploy removes the old build's chunks, so once a newer version is spotted the next navigation is a full page load.
    beforeNavigate(({ willUnload, shallow, to }) => {
        if (updated.current && !willUnload && !shallow && to?.url) location.href = to.url.href;
    });

    // Host only, full links carry Discord ids and player tags.
    function trackOutbound(event: MouseEvent) {
        const link = event.target instanceof Element ? event.target.closest<HTMLAnchorElement>("a[href]") : null;
        if (link?.protocol.startsWith("http") && link.host !== location.host) window.jpa?.trackOutbound(`https://${link.host}/`);
    }
</script>

<svelte:head>
    {#if !dev}
        <script src="https://mtx.clashwithjpa.com/api/script.js" data-site-id="42a142b5a609" data-namespace="jpa" defer></script>
    {/if}
</svelte:head>

<svelte:window
    onclickcapture={trackOutbound}
    onpagehide={() => (history.scrollRestoration = "auto")}
    onpageshow={(event) => event.persisted && (history.scrollRestoration = "manual")}
/>

<div id="app" class="h-dvh w-full">
    {@render children()}
</div>

{#if !framed}
    <Dock />
{/if}

<CommandPalette />

<Snowfall />
