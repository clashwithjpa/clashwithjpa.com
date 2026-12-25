<script lang="ts">
    import OverlayScrollbar from "#lib/components/ui/OverlayScrollbar.svelte";
    import { browser } from "$app/env";
</script>

<svelte:head>
    <!-- Without JavaScript this bar never draws, so keep the native one -->
    <noscript>
        <style>
            html {
                scrollbar-width: auto;
            }
            html::-webkit-scrollbar {
                display: block;
            }
        </style>
    </noscript>
</svelte:head>

<OverlayScrollbar viewport={browser ? document.documentElement : null} tone="coc" />
