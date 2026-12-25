<script lang="ts">
    import { fieldLabel, type AuditChange, type AuditResolver } from "#lib/config/auditLog.js";
    import SolarArrowRight from "~icons/solar/arrow-right-linear";
    import AuditValueView from "./AuditValueView.svelte";

    let { changes, resolver }: { changes: AuditChange[]; resolver: AuditResolver } = $props();
</script>

<dl class="flex flex-col gap-2.5 text-sm">
    {#each changes as c (c.field)}
        <div class="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
            <dt class="text-taupe-400">{fieldLabel(c.field)}</dt>
            <dd class="flex min-w-0 flex-wrap items-center justify-end gap-x-1.5 text-right">
                {#if "before" in c && "after" in c}
                    <AuditValueView field={c.field} value={c.before} {resolver} muted />
                    <SolarArrowRight class="size-3.5 shrink-0 text-taupe-400" />
                    <AuditValueView field={c.field} value={c.after} {resolver} />
                {:else if "after" in c}
                    <AuditValueView field={c.field} value={c.after} {resolver} />
                {:else}
                    <AuditValueView field={c.field} value={c.before} {resolver} muted />
                {/if}
            </dd>
        </div>
    {/each}
</dl>
