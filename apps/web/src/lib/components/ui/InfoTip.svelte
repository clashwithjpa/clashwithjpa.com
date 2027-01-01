<script lang="ts">
    import { cn } from "#lib/utils.js";
    import SolarInfoCircle from "~icons/solar/info-circle-bold-duotone";

    let { note, label, class: className = "" }: { note: string; label: string; class?: string } = $props();
</script>

<button
    type="button"
    class={cn(
        "relative z-1 shrink-0 rounded-full p-1 text-taupe-400 transition-colors duration-200 outline-none hover:text-taupe-50 focus-visible:ring-2 focus-visible:ring-taupe-400/70",
        className,
    )}
    aria-label={label}
    data-tip={note}
    data-tip-tap
>
    <SolarInfoCircle class="size-4" />
</button>
