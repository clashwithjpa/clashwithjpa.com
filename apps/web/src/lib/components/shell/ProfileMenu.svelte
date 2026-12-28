<script lang="ts">
    import { authClient } from "#lib/auth.js";
    import Avatar from "#lib/components/ui/Avatar.svelte";
    import Button from "#lib/components/ui/Button.svelte";
    import Drawer from "#lib/components/ui/mobile/Drawer.svelte";
    import RawPopup from "#lib/components/ui/RawPopup.svelte";
    import Toggle from "#lib/components/ui/Toggle.svelte";
    import { ROLE_CONFIG, type Role } from "#lib/config/roles.js";
    import { cn } from "#lib/utils.js";
    import { glideText } from "#lib/utils/glide.js";
    import { canInstall, installApp } from "#lib/utils/install.svelte.js";
    import { storage } from "#lib/utils/storage.svelte.js";
    import { compact } from "#lib/utils/viewport.svelte.js";
    import SolarDownload from "~icons/solar/download-minimalistic-bold-duotone";
    import SolarExit from "~icons/solar/exit-bold-duotone";
    import SolarFullScreen from "~icons/solar/full-screen-bold-duotone";
    import SolarHomeAngle from "~icons/solar/home-angle-bold-duotone";
    import SolarMoon from "~icons/solar/moon-bold-duotone";
    import SolarSnowflake from "~icons/solar/snowflake-bold-duotone";
    import { canFullscreen, signOut, toggleFullscreen } from "./account";
    import LightMode from "./LightMode.svelte";

    let { expanded = false, class: className = "" }: { expanded?: boolean; class?: string } = $props();

    const session = authClient.useSession();
    const user = $derived($session.data?.user);
    const role = $derived((user?.role as Role) || "unverified");

    let open = $state(false);
</script>

{#snippet face()}
    {#if user}
        <span class="shrink-0" data-glide><Avatar src={user.image} {role} size="sm" /></span>
        <span class={cn("flex min-w-0 flex-col text-left", glideText(expanded))} data-glide>
            <span class="truncate text-sm font-medium text-taupe-100">{user.name}</span>
            <span class="truncate text-xs text-taupe-400">{ROLE_CONFIG[role]?.label ?? role}</span>
        </span>
    {:else}
        <span class="size-10 shrink-0 skeleton rounded-full"></span>
    {/if}
{/snippet}

{#snippet body()}
    <div class="flex flex-col gap-4">
        <div class="flex flex-col gap-1.5">
            <Button variant="ghost" href="/" class="justify-start px-3"><SolarHomeAngle class="size-5" />Back to the site</Button>
            {#if canInstall()}
                <Button variant="ghost" class="justify-start px-3" onclick={installApp}>
                    <SolarDownload class="size-5" />Install app
                </Button>
            {/if}
            {#if canFullscreen()}
                <Button variant="ghost" class="justify-start px-3" onclick={toggleFullscreen}>
                    <SolarFullScreen class="size-5" />Toggle fullscreen
                </Button>
            {/if}
        </div>
        <div class="flex flex-col gap-4 px-3 py-1 text-sm text-taupe-200 *:flex *:items-center *:justify-between">
            <div>
                <span class="flex items-center gap-2"><SolarSnowflake class="size-5 text-taupe-400" />Snowfall</span>
                <Toggle bind:checked={storage.snowfall} label="Snowfall" />
            </div>
            <div>
                <span class="flex items-center gap-2"><SolarMoon class="size-5 text-taupe-400" />Light mode</span>
                <LightMode />
            </div>
        </div>
        <Button variant="ghost-danger" class="justify-start px-3" onclick={signOut}>
            <SolarExit class="size-5" />Sign out
        </Button>
    </div>
{/snippet}

{#if compact.current}
    <button type="button" class={className} aria-haspopup="dialog" aria-label="Profile menu" onclick={() => (open = true)}>
        {#if user}
            <Avatar src={user.image} {role} size="xs" class="size-6" />
        {:else}
            <span class="size-6 shrink-0 skeleton rounded-full"></span>
        {/if}
        You
    </button>
    <Drawer bind:open title={user?.name}>{@render body()}</Drawer>
{:else}
    <RawPopup
        bind:open
        placement="top-start"
        label="Profile menu"
        class={cn("rounded-2xl hover:bg-taupe-800", expanded ? "w-full" : "w-18")}
        contentClass="w-72 p-3"
    >
        {#snippet trigger()}
            <span class={cn("flex items-center gap-3 p-2", !expanded && "justify-center")}>{@render face()}</span>
        {/snippet}
        {@render body()}
    </RawPopup>
{/if}
