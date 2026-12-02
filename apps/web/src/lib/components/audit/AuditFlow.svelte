<script lang="ts">
    import Avatar from "#lib/components/ui/Avatar.svelte";
    import RoleBadge from "#lib/components/ui/RoleBadge.svelte";
    import TownHall from "#lib/components/ui/TownHall.svelte";
    import { actionConfig, VARIANT_TILE, type AuditEntity, type AuditEntry, type AuditResolver, type ResolvedEntity } from "#lib/config/auditLog.js";
    import { cn } from "#lib/utils.js";
    import TablerCalendar from "~icons/tabler/calendar";
    import TablerHash from "~icons/tabler/hash";
    import TablerKey from "~icons/tabler/key";
    import TablerListDetails from "~icons/tabler/list-details";
    import TablerRobot from "~icons/tabler/robot";
    import TablerShieldHalf from "~icons/tabler/shield-half";
    import TablerSwords from "~icons/tabler/swords";
    import TablerUser from "~icons/tabler/user";

    let {
        entry,
        resolver,
        onPick,
    }: {
        entry: AuditEntry;
        resolver: AuditResolver;
        // A node was clicked: show everything about that user or thing.
        onPick: (entity: AuditEntity, name: string) => void;
    } = $props();

    type FlowNode = { key: string; label: string; entity: AuditEntity | null; resolved: ResolvedEntity | null };

    const cfg = $derived(actionConfig(entry.action));
    const impersonatorId = $derived(
        entry.context?.impersonatorId && entry.context.impersonatorId !== entry.actorId ? entry.context.impersonatorId : null,
    );

    const RELATION_LABEL: Record<string, string> = {
        target: "Affected",
        applicant: "Applicant",
        account: "Account",
        owner: "Owner",
        member: "Member",
        season: "Season",
        leader: "Leader",
        "assigned clan": "Assigned clan",
    };

    const node = (key: string, label: string, entity: AuditEntity | null, fallback?: string | null): FlowNode => ({
        key,
        label,
        entity,
        resolved: entity ? resolver.entity(entity, fallback) : null,
    });

    // What fed into the actor: the key they used, or whoever was impersonating them.
    const sources = $derived.by(() => {
        const out: FlowNode[] = [];
        if (entry.source === "api")
            out.push(node("key", "Through API key", entry.apiKeyId ? { type: "api_key", id: entry.apiKeyId } : null, entry.apiKeyName));
        if (impersonatorId) out.push(node("imp", "Impersonated by", { type: "user", id: impersonatorId }));
        return out;
    });
    const actor = $derived(node("actor", "Did this", entry.actorId ? { type: "user", id: entry.actorId } : null));
    const targets = $derived(
        (entry.subjects ?? [])
            .filter((s) => !(s.type === "user" && s.id && s.id === entry.actorId))
            .map((s, i) => node(`t${i}`, RELATION_LABEL[s.relation ?? ""] ?? s.relation ?? "", s)),
    );
    const itemCount = $derived((entry.metadata?.itemsTotal as number | undefined) ?? entry.items?.length ?? 0);
    const eventSummary = $derived.by(() => {
        const n = entry.changes?.length ?? 0;
        if (n) return `${n} field${n === 1 ? "" : "s"} changed`;
        if (itemCount) return `${itemCount.toLocaleString()} affected`;
        return null;
    });

    const ENTITY_ICONS = {
        clan: TablerShieldHalf,
        cwl_clan: TablerSwords,
        cwl_season: TablerCalendar,
        api_key: TablerKey,
        discord_channel: TablerHash,
        coc_account: TablerUser,
        user: TablerUser,
    } as const;

    // ── Wires ──
    // Nodes lay out in normal flow; wires are measured from them and drawn in an SVG underneath.
    let container = $state<HTMLDivElement | null>(null);
    const els: Record<string, HTMLElement | undefined> = $state({});
    let size = $state({ w: 0, h: 0 });
    let wires = $state<{ id: string; d: string }[]>([]);

    // px-3 padding plus half the 32px icon, so the trunk runs through each card's icon.
    const TRUNK_X = 28;

    function measure() {
        if (!container) return;
        const box = container.getBoundingClientRect();
        const rect = (key: string) => {
            const r = els[key]?.getBoundingClientRect();
            return r ? { x: r.left - box.left, y: r.top - box.top, w: r.width, h: r.height } : null;
        };
        const next: typeof wires = [];
        const vertical = (from: string, to: string) => {
            const a = rect(from);
            const b = rect(to);
            if (!a || !b) return;
            const x = a.x + TRUNK_X;
            next.push({ id: `${from}-${to}`, d: `M ${x} ${a.y + a.h} L ${x} ${b.y}` });
        };
        let prev: string | null = null;
        for (const s of sources) {
            if (prev) vertical(prev, s.key);
            prev = s.key;
        }
        if (prev) vertical(prev, "actor");
        vertical("actor", "event");

        const ev = rect("event");
        if (ev) {
            const x0 = ev.x + TRUNK_X;
            const y0 = ev.y + ev.h;
            for (const t of [...targets.map((t) => t.key), ...(itemCount && !targets.length ? ["items"] : [])]) {
                const r = rect(t);
                if (!r) continue;
                const y1 = r.y + r.h / 2;
                next.push({ id: `event-${t}`, d: `M ${x0} ${y0} L ${x0} ${y1 - 10} Q ${x0} ${y1} ${x0 + 10} ${y1} L ${r.x} ${y1}` });
            }
        }
        size = { w: box.width, h: box.height };
        wires = next;
    }

    $effect(() => {
        entry;
        targets;
        sources;
        if (!container) return;
        let frame = 0;
        const schedule = () => {
            cancelAnimationFrame(frame);
            frame = requestAnimationFrame(measure);
        };
        const observer = new ResizeObserver(schedule);
        observer.observe(container);
        schedule();
        return () => {
            observer.disconnect();
            cancelAnimationFrame(frame);
        };
    });
</script>

{#snippet entityBody(n: FlowNode)}
    {@const r = n.resolved}
    {#if r?.user}
        {@const u = r.user}
        <Avatar src={u.image} name={u.name} role={u.role} ghost={u.ghost} size="xs" />
        <div class="flex min-w-0 flex-1 flex-col">
            <span class={cn("truncate text-sm font-medium", u.ghost ? "text-stone-400 italic" : "text-stone-100")}>{u.name}</span>
            <span class="truncate font-mono text-[11px] text-stone-500">{u.ghost ? "No longer exists" : (u.discordId ?? "")}</span>
        </div>
        {#if u.role && !u.ghost}
            <RoleBadge role={u.role} class="hidden shrink-0 @xs:flex" />
        {/if}
    {:else if r}
        {@const Icon = ENTITY_ICONS[r.type]}
        {#if r.type === "coc_account" && r.account?.townHall}
            <TownHall level={r.account.townHall} class="size-8 shrink-0" />
        {:else}
            <div class="grid size-8 shrink-0 place-items-center rounded-lg bg-stone-900 text-stone-400"><Icon class="size-4" /></div>
        {/if}
        <div class="flex min-w-0 flex-1 flex-col">
            <span class={cn("truncate text-sm font-medium", r.gone ? "text-stone-400 italic" : "text-stone-100")}>{r.name}</span>
            <span class="truncate text-[11px] text-stone-500">{r.gone && r.type !== "coc_account" ? "No longer exists" : (r.detail ?? "")}</span>
        </div>
    {:else}
        <div class="grid size-8 shrink-0 place-items-center rounded-full bg-stone-900 text-stone-400"><TablerRobot class="size-4" /></div>
        <span class="text-sm font-medium text-stone-100">System</span>
    {/if}
{/snippet}

{#snippet card(n: FlowNode)}
    <button
        type="button"
        bind:this={els[n.key]}
        disabled={!n.entity?.id}
        onclick={() => n.entity && n.resolved && onPick(n.entity, n.resolved.name)}
        class="relative z-10 flex w-full cursor-pointer flex-col gap-1.5 rounded-lg bg-stone-800/50 px-3 py-2 text-left transition-colors duration-200 enabled:hover:bg-stone-800 disabled:cursor-default"
    >
        <span class="text-[11px] font-medium text-stone-500">{n.label}</span>
        <span class="flex items-center gap-2.5">{@render entityBody(n)}</span>
    </button>
{/snippet}

<div bind:this={container} class="@container relative">
    <svg class="pointer-events-none absolute inset-0 z-0 overflow-visible" width={size.w} height={size.h} aria-hidden="true">
        {#each wires as w (w.id)}
            <path d={w.d} fill="none" class="stroke-stone-700" stroke-width="1.5" stroke-linecap="round" />
        {/each}
    </svg>

    <div class="relative flex flex-col gap-3">
        {#each sources as s (s.key)}
            {@render card(s)}
        {/each}

        {@render card(actor)}

        <div bind:this={els.event} class={cn("relative z-10 flex items-center gap-2.5 rounded-lg border-2 px-3 py-2", VARIANT_TILE[cfg.variant])}>
            <div class="grid size-8 shrink-0 place-items-center rounded-lg bg-black/25"><cfg.icon class="size-4" /></div>
            <div class="flex min-w-0 flex-col">
                <span class="truncate text-sm font-semibold">{cfg.label}</span>
                {#if eventSummary}<span class="truncate text-[11px] opacity-75">{eventSummary}</span>{/if}
            </div>
        </div>

        {#if targets.length || itemCount}
            <div class="flex flex-col gap-3 pl-12">
                {#each targets as t (t.key)}
                    {@render card(t)}
                {/each}
                {#if itemCount && !targets.length}
                    <div bind:this={els.items} class="relative z-10 flex items-center gap-2.5 rounded-lg bg-stone-800/50 px-3 py-2">
                        <div class="grid size-8 shrink-0 place-items-center rounded-lg bg-stone-900 text-stone-400">
                            <TablerListDetails class="size-4" />
                        </div>
                        <span class="text-sm font-medium text-stone-100">{itemCount.toLocaleString()} affected</span>
                    </div>
                {/if}
            </div>
        {/if}
    </div>
</div>
