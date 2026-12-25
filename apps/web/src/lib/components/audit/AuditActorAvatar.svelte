<script lang="ts">
    import Avatar from "#lib/components/ui/Avatar.svelte";
    import { actionConfig, actorOf, VARIANT_TEXT, type AuditEntry, type AuditResolver } from "#lib/config/auditLog.js";
    import { cn } from "#lib/utils.js";
    import SolarBot from "~icons/solar/bot-bold-duotone";

    let { entry, resolver, size = "xs" }: { entry: AuditEntry; resolver: AuditResolver; size?: "xs" | "sm" } = $props();

    const cfg = $derived(actionConfig(entry.action));
    const actor = $derived(actorOf(entry, resolver));
</script>

<div class="relative shrink-0">
    {#if actor}
        <Avatar src={actor.image} discordId={actor.discordId} role={actor.role} ghost={actor.ghost} {size} />
    {:else}
        <div class={cn("grid place-items-center rounded-full bg-taupe-800 text-taupe-400", size === "sm" ? "size-10" : "size-8")}>
            <SolarBot class="size-1/2" />
        </div>
    {/if}
    <div class={cn("absolute -bottom-1 -left-1.5 grid size-4.5 place-items-center rounded-full bg-taupe-900", VARIANT_TEXT[cfg.variant])}>
        <cfg.icon class="size-3.5" />
    </div>
</div>
