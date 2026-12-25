<script lang="ts">
    import Badge from "#lib/components/ui/Badge.svelte";
    import { TONE, TONE_TEXT } from "#lib/components/ui/tones.js";
    import { formatDateTime, formatRelativeTime } from "#lib/utils.js";
    import SolarDangerTriangle from "~icons/solar/danger-triangle-bold-duotone";
    import SolarEyeClosed from "~icons/solar/eye-closed-bold-duotone";
    import SolarFlag from "~icons/solar/flag-bold-duotone";
    import SolarGalleryWide from "~icons/solar/gallery-wide-bold-duotone";
    import SolarLinkBroken from "~icons/solar/link-broken-bold-duotone";
    import SolarPenNewSquare from "~icons/solar/pen-new-square-bold-duotone";
    import { reportReasons } from "./community";

    type Reason = keyof typeof reportReasons;
    let {
        hidden,
        changedAt,
        reports = 0,
        reasons = {},
        edited = false,
    }: { hidden: boolean; changedAt: string; reports?: number; reasons?: Partial<Record<Reason, number>>; edited?: boolean } = $props();

    const ICONS = { broken_link: SolarLinkBroken, mismatched_image: SolarGalleryWide, abuse: SolarDangerTriangle };
    const tone = $derived(hidden ? "red" : "amber");
    const Icon = $derived(hidden ? SolarEyeClosed : SolarFlag);
    const found = $derived(Object.entries(reasons) as [Reason, number][]);
</script>

<div class={["-mx-5 -mt-5 flex flex-col gap-2.5 px-5 py-3.5", hidden ? "bg-red-500/15" : "bg-amber-500/15"]}>
    <div class="flex min-w-0 items-center gap-3">
        <span class={["grid size-9 shrink-0 place-items-center rounded-xl", TONE[tone]]}><Icon class="size-5" /></span>
        <div class="min-w-0 flex-1">
            <p class={["text-sm font-semibold", TONE_TEXT[tone]]}>
                {hidden ? "Hidden from members" : `${reports} ${reports === 1 ? "report" : "reports"}`}
            </p>
            <p class="text-xs text-taupe-300">
                {#if hidden}
                    <time datetime={changedAt} data-tip={formatDateTime(changedAt)}>{formatRelativeTime(changedAt)}</time>
                {:else}
                    Still visible to members
                {/if}
            </p>
        </div>
        {#if edited}
            <span data-tip="Changed after it was reported, so the problem may be fixed">
                <Badge content="Edited since" variant="blue" icon={SolarPenNewSquare} />
            </span>
        {/if}
    </div>
    {#if found.length}
        <ul class="flex flex-wrap gap-1.5">
            {#each found as [reason, count] (reason)}
                <li>
                    <Badge
                        icon={ICONS[reason]}
                        iconSize="size-3.5"
                        variant={reason === "abuse" ? "red" : "amber"}
                        content="{reportReasons[reason]}{count > 1 ? ` × ${count}` : ''}"
                    />
                </li>
            {/each}
        </ul>
    {/if}
</div>
