<script lang="ts">
    import { ROLE_CONFIG, type Role } from "#lib/config/roles.js";
    import { defaultAvatar } from "#lib/discord/avatar.js";
    import { cn } from "#lib/utils.js";
    import TablerGhost2 from "~icons/tabler/ghost-2";

    let {
        src,
        discordId = null,
        role = null,
        size = "md",
        ghost = false,
        class: className = "",
    }: {
        src?: string | null;
        discordId?: string | null;
        role?: Role | null;
        size?: "2xs" | "xs" | "sm" | "md" | "lg" | "xl" | "2xl" | "3xl";
        ghost?: boolean;
        class?: string;
    } = $props();

    const sizeClass = {
        "2xs": "size-5",
        xs: "size-8",
        sm: "size-10",
        md: "size-12",
        lg: "size-16",
        xl: "size-20",
        "2xl": "size-24",
        "3xl": "size-32",
    } as const;

    const config = $derived(!ghost && role && role in ROLE_CONFIG ? ROLE_CONFIG[role] : null);
    // Saved Discord avatar URLs stop working once the person changes their avatar.
    let broken = $state<string | null>(null);
    const imgSrc = $derived(src && src !== broken ? src : defaultAvatar(discordId));
</script>

<div class={cn("relative shrink-0", sizeClass[size], className)}>
    {#if config}
        <div
            class={cn("absolute inset-0 rounded-full", config.decoration.animated && "ring-spin")}
            style="background: {config.decoration.gradient};"
        ></div>
    {:else}
        <div class="absolute inset-0 rounded-full border-2 border-stone-700/50"></div>
    {/if}

    <div class="absolute inset-0.5 overflow-hidden rounded-full bg-stone-950">
        {#if ghost}
            <div class="grid size-full place-items-center bg-stone-800 text-stone-400">
                <TablerGhost2 class="size-3/5" />
            </div>
        {:else}
            <img src={imgSrc} alt="" draggable="false" class="size-full object-cover" onerror={() => (broken = src ?? null)} />
        {/if}
    </div>
</div>

<style>
    .ring-spin {
        animation: ringSpin 3s linear infinite;
    }

    @keyframes ringSpin {
        to {
            transform: rotate(360deg);
        }
    }
</style>
