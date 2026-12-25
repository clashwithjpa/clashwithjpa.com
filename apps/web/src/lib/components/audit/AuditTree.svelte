<script lang="ts">
    import Avatar from "#lib/components/ui/Avatar.svelte";
    import { TONE, TONE_TEXT } from "#lib/components/ui/tones.js";
    import TownHall from "#lib/components/ui/TownHall.svelte";
    import {
        actionConfig,
        fieldLabel,
        savedName,
        type AuditEntity,
        type AuditEntry,
        type AuditResolver,
        type ResolvedEntity,
    } from "#lib/config/auditLog.js";
    import { cn } from "#lib/utils.js";
    import SolarBot from "~icons/solar/bot-bold-duotone";
    import SolarCalendar from "~icons/solar/calendar-bold-duotone";
    import SolarChecklist from "~icons/solar/checklist-minimalistic-bold-duotone";
    import SolarCupStar from "~icons/solar/cup-star-bold-duotone";
    import SolarHashtag from "~icons/solar/hashtag-linear";
    import SolarKey from "~icons/solar/key-bold-duotone";
    import SolarShieldMinimalistic from "~icons/solar/shield-minimalistic-bold-duotone";
    import SolarUserRounded from "~icons/solar/user-rounded-bold-duotone";

    let {
        entry,
        impersonatorId,
        resolver,
        onPick,
    }: {
        entry: AuditEntry;
        impersonatorId: string | null;
        resolver: AuditResolver;
        onPick: (entity: AuditEntity, name: string) => void;
    } = $props();

    type Node = { label: string; entity: AuditEntity | null; resolved: ResolvedEntity | null; children: Node[] };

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
    const ENTITY_ICONS = {
        clan: SolarShieldMinimalistic,
        cwl_clan: SolarCupStar,
        cwl_season: SolarCalendar,
        api_key: SolarKey,
        discord_channel: SolarHashtag,
        coc_account: SolarUserRounded,
        user: SolarUserRounded,
    } as const;

    const node = (label: string, entity: AuditEntity | null, fallback?: string | null, children: Node[] = []): Node => ({
        label,
        entity,
        resolved: entity ? resolver.entity(entity, fallback) : null,
        children,
    });

    const cfg = $derived(actionConfig(entry.action));

    const chain = $derived.by(() => {
        const out: Node[] = [];
        if (impersonatorId) out.push(node("Impersonating", { type: "user", id: impersonatorId }));
        out.push(node("Did this", entry.actorId ? { type: "user", id: entry.actorId } : null));
        if (entry.source === "api" && entry.apiKeyId) out.push(node("Through API key", { type: "api_key", id: entry.apiKeyId }, entry.apiKeyName));
        return out;
    });

    const affected = $derived.by(() => {
        const subjects = (entry.subjects ?? []).filter((s) => !(s.type === "user" && s.id && s.id === entry.actorId));
        const account = subjects.find((s) => s.type === "coc_account");
        const holdsAccount = (s: AuditEntity) => !!account && s.type === "user" && (s.relation === "owner" || s.relation === "applicant");
        const toNode = (s: (typeof subjects)[number], children: Node[] = []) =>
            node(RELATION_LABEL[s.relation ?? ""] ?? s.relation ?? "", s, savedName(entry, s), children);

        return subjects
            .filter((s) => !holdsAccount(s))
            .map((s) => toNode(s, s === account ? subjects.filter(holdsAccount).map((holder) => toNode(holder)) : []));
    });

    const items = $derived((entry.metadata?.itemsTotal as number | undefined) ?? entry.items?.length ?? 0);
    const summary = $derived.by(() => {
        const changes = entry.changes ?? [];
        if (changes.length === 1) return `${fieldLabel(changes[0]!.field)} changed`;
        if (changes.length) return `${changes.length} fields changed`;
        const { linesAdded, linesRemoved } = (entry.metadata ?? {}) as { linesAdded?: number; linesRemoved?: number };
        return linesAdded || linesRemoved ? `${linesAdded ?? 0} lines added, ${linesRemoved ?? 0} removed` : null;
    });

    function detail(r: ResolvedEntity) {
        if (r.user) return r.user.ghost ? "No longer exists" : r.user.discordId;
        return r.gone && r.type !== "coc_account" ? "No longer exists" : r.detail;
    }
</script>

{#snippet card(n: Node)}
    {const { label, entity, resolved } = $derived(n)}
    <button
        type="button"
        disabled={!entity?.id}
        onclick={() => entity && resolved && onPick(entity, resolved.name)}
        class="tap @container flex h-13 w-full items-center gap-3 rounded-xl px-2.5 text-left outline-none focus-visible:ring-2 focus-visible:ring-taupe-400/70 enabled:hover:bg-taupe-700"
    >
        {#if resolved?.user}
            <Avatar src={resolved.user.image} discordId={resolved.user.discordId} role={resolved.user.role} ghost={resolved.user.ghost} size="xs" />
        {:else if resolved?.type === "coc_account" && resolved.account?.townHall}
            <TownHall level={resolved.account.townHall} class="size-8 shrink-0" />
        {:else}
            {const Icon = $derived(resolved ? ENTITY_ICONS[resolved.type] : SolarBot)}
            <span class="grid size-8 shrink-0 place-items-center {TONE_TEXT[resolved?.type === 'api_key' && !resolved.gone ? 'green' : 'ghost']}">
                <Icon class="size-5.5" />
            </span>
        {/if}
        <span class="flex min-w-0 flex-1 flex-col">
            <span class={cn("truncate text-sm font-medium", resolved?.gone || resolved?.user?.ghost ? "text-taupe-400 italic" : "text-taupe-100")}>
                {resolved?.name ?? "System"}
            </span>
            <span class="truncate text-xs text-taupe-400">{[label, resolved && detail(resolved)].filter(Boolean).join(" · ")}</span>
        </span>
    </button>
{/snippet}

{#snippet elbow(first: boolean, last: boolean)}
    <span
        class={cn(
            "pointer-events-none absolute -left-1.75 w-3.75 rounded-bl-xl border-b-2 border-l-2 border-taupe-600",
            first ? "-top-3 h-10" : "-top-1 h-8",
        )}
        aria-hidden="true"
    ></span>
    {#if !last}<span class="pointer-events-none absolute top-0 -bottom-1 -left-1.75 w-0.5 bg-taupe-600" aria-hidden="true"></span>{/if}
{/snippet}

{#snippet branches(nodes: Node[], count = 0)}
    {#if nodes.length || count}
        <ul class="flex flex-col gap-1 pt-1 pl-8">
            {#each nodes as n, i (i)}
                <li class="relative">
                    {@render card(n)}
                    {@render elbow(i === 0, i === nodes.length - 1 && !count)}
                    {@render branches(n.children)}
                </li>
            {/each}
            {#if count}
                <li class="relative flex h-13 items-center gap-3 px-2.5">
                    <span class="grid size-8 shrink-0 place-items-center text-taupe-400"><SolarChecklist class="size-5.5" /></span>
                    <span class="text-sm font-medium text-taupe-100">{count.toLocaleString()} affected</span>
                    {@render elbow(nodes.length === 0, true)}
                </li>
            {/if}
        </ul>
    {/if}
{/snippet}

<ol class="flex flex-col gap-1 rounded-2xl bg-taupe-800 p-1.5">
    {#each chain as n, i (i)}
        <li class="relative">
            {@render card(n)}
            <span class="pointer-events-none absolute top-11 left-6.25 h-5 w-0.5 rounded-full bg-taupe-600" aria-hidden="true"></span>
        </li>
    {/each}
    <li>
        <div class="flex h-13 items-center gap-3 px-2.5">
            <span class={cn("grid size-8 shrink-0 place-items-center rounded-xl", TONE[cfg.variant])}><cfg.icon class="size-5" /></span>
            <span class="flex min-w-0 flex-col">
                <span class="truncate text-sm font-medium text-taupe-100">{cfg.label}</span>
                {#if summary}<span class="truncate text-xs text-taupe-400">{summary}</span>{/if}
            </span>
        </div>
        {@render branches(affected, items)}
    </li>
</ol>
