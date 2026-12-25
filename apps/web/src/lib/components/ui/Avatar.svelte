<script lang="ts" module>
    import type { Role } from "#lib/config/roles.js";
    import type { Component } from "svelte";
    import SolarCrownMinimalistic from "~icons/solar/crown-minimalistic-bold";
    import SolarCrownStar from "~icons/solar/crown-star-bold";
    import SolarDocumentText from "~icons/solar/document-text-bold";
    import SolarVerifiedCheck from "~icons/solar/verified-check-bold";
    import SolarWrench from "~icons/solar/wrench-bold";

    type Charm = { icon: Component; class: string };

    const CROWN = "-top-[19%] -left-[7%] size-[50%] -rotate-24 drop-shadow-sm drop-shadow-taupe-950";
    const CORNER = "-right-[4%] -bottom-[4%] size-[40%] rounded-full";

    const DECORATIONS: Record<Role, { edge: string; charm?: Charm }> = {
        unverified: { edge: "bg-taupe-600" },
        verified: {
            edge: "bg-emerald-500",
            charm: { icon: SolarVerifiedCheck, class: `${CORNER} text-emerald-400` },
        },
        reviewer: {
            edge: "bg-violet-500",
            charm: { icon: SolarDocumentText, class: `${CORNER} bg-violet-400 p-[8%] text-taupe-950` },
        },
        manager: {
            edge: "bg-sky-500",
            charm: { icon: SolarWrench, class: `${CORNER} bg-sky-400 p-[8%] text-taupe-950` },
        },
        admin: {
            edge: "bg-amber-500",
            charm: { icon: SolarCrownMinimalistic, class: `${CROWN} text-amber-400` },
        },
        superadmin: {
            edge: "bg-red-500",
            charm: { icon: SolarCrownStar, class: `${CROWN} text-red-400` },
        },
    };
</script>

<script lang="ts">
    import { defaultAvatar, discordImage } from "#lib/discord/avatar.js";
    import { cn } from "#lib/utils.js";
    import type { Attachment } from "svelte/attachments";
    import SolarGhost from "~icons/solar/ghost-bold-duotone";

    let {
        src,
        discordId = null,
        role = null,
        size = "md",
        ghost = false,
        square = false,
        initials,
        class: className = "",
    }: {
        src?: string | null;
        discordId?: string | null;
        role?: Role | null;
        size?: "xs" | "sm" | "md" | "lg" | "xl" | "2xl" | "3xl";
        ghost?: boolean;
        square?: boolean;
        initials?: string;
        class?: string;
    } = $props();

    const SIZES = {
        xs: ["size-8", 32],
        sm: ["size-10", 40],
        md: ["size-12", 48],
        lg: ["size-16", 64],
        xl: ["size-20", 80],
        "2xl": ["size-24", 96],
        "3xl": ["size-32", 128],
    } as const;

    const decoration = $derived(!ghost && role && role in DECORATIONS ? DECORATIONS[role] : null);
    const charm = $derived(decoration?.charm);
    const cornerCharm = $derived(charm?.class.startsWith(CORNER));
    // Saved Discord avatar URLs stop working once the person changes their avatar.
    let broken = $state<string | null>(null);
    const image = $derived(discordImage(src && src !== broken ? src : defaultAvatar(discordId), SIZES[size][1]));

    const lettered = $derived(initials !== undefined && (!src || src === broken));
    const shape = $derived(square ? "rounded-2xl" : "rounded-full");

    let loaded = $state<string | null>(null);
    let active = $state(false);
    let moving = $state<string | null>(null);

    const playOnHover: Attachment<HTMLElement> = (node) => {
        const host = node.closest("a, button, tr, label, [role='button'], [role='menuitem'], [role='option'], [data-avatar-host]") ?? node;
        const reduced = matchMedia("(prefers-reduced-motion: reduce)");
        const start = () => (active = !reduced.matches);
        // Also fires while a removed row is torn down, where Svelte forbids state changes.
        const stop = () => queueMicrotask(() => (active = false));
        host.addEventListener("pointerenter", start);
        host.addEventListener("pointerleave", stop);
        host.addEventListener("focusin", start);
        host.addEventListener("focusout", stop);
        return () => {
            host.removeEventListener("pointerenter", start);
            host.removeEventListener("pointerleave", stop);
            host.removeEventListener("focusin", start);
            host.removeEventListener("focusout", stop);
        };
    };
</script>

<div class={cn("relative shrink-0", SIZES[size][0], className)} {@attach playOnHover}>
    <div
        class={cn(
            "absolute inset-0 overflow-hidden",
            shape,
            decoration && ["p-0.5", decoration.edge],
            cornerCharm && "mask-[radial-gradient(ellipse_25%_25%_at_84%_84%,transparent_97%,black)]",
        )}
    >
        <div class={cn("relative size-full overflow-hidden bg-taupe-950", shape)}>
            {#if ghost}
                <div class="grid size-full place-items-center bg-taupe-800 text-taupe-400">
                    <SolarGhost class="size-3/5" />
                </div>
            {:else if lettered}
                <div class="grid size-full place-items-center bg-taupe-700 text-sm font-semibold text-taupe-200">{initials}</div>
            {:else}
                {#if loaded !== image.still}<span class={cn("absolute inset-0 skeleton", shape)}></span>{/if}
                <img
                    src={image.still}
                    alt=""
                    draggable="false"
                    loading="lazy"
                    decoding="async"
                    class="relative size-full object-cover"
                    onload={() => (loaded = image.still)}
                    onerror={() => {
                        loaded = image.still;
                        broken = src ?? null;
                    }}
                />
                {#if active && image.animated}
                    <img
                        src={image.animated}
                        alt=""
                        draggable="false"
                        class={cn("absolute inset-0 size-full object-cover", moving !== image.animated && "invisible")}
                        onload={() => (moving = image.animated)}
                    />
                {/if}
            {/if}
        </div>
    </div>

    {#if charm}
        <span class={cn("pointer-events-none absolute grid place-items-center", charm.class)} aria-hidden="true">
            <charm.icon class="size-full" />
        </span>
    {/if}
</div>
