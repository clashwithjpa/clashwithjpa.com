<script lang="ts">
    import { cn } from "#lib/utils.js";
    import { dayText, type CwlWar } from "./cwl";

    let { days, selected, onselect }: { days: (CwlWar | null)[]; selected?: number; onselect?: (day: number) => void } = $props();

    const LETTER = { win: "W", lose: "L", tie: "D" } as const;
    const LOOK = {
        win: "from-[#a6dc5a] to-[#4f961d]",
        lose: "from-[#ff8a75] to-[#c22a1a]",
        tie: "from-taupe-400 to-taupe-600",
        inWar: "from-[#ffcd6a] to-[#d97a1e]",
    } as const;

    const lookOf = (war: CwlWar | null) => war && (war.result ? LOOK[war.result] : war.state === "inWar" ? LOOK.inWar : null);
</script>

<ol class="grid grid-cols-7 gap-1 font-coc" aria-label="War days">
    {#each days as war, i (i)}
        {const look = $derived(lookOf(war))}
        {const text = $derived(dayText(war, i + 1))}
        <li class="min-w-0" data-tip={text}>
            <svelte:element
                this={onselect && war ? "button" : "span"}
                type={onselect && war ? "button" : undefined}
                role={onselect && war ? undefined : "img"}
                aria-label={text}
                aria-pressed={onselect && war ? selected === i + 1 : undefined}
                onclick={onselect && war ? () => onselect(i + 1) : undefined}
                class={cn(
                    "flex h-8 w-full items-center justify-center rounded-lg text-sm font-bold tabular-nums",
                    look
                        ? cn("border border-black bg-linear-to-b text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.35)] text-outline", look)
                        : cn("coc-slot", war ? "text-[#ffcd6a]" : "text-parchment/35"),
                    onselect &&
                        war &&
                        "cursor-pointer transition-[filter] duration-200 outline-none hover:brightness-115 focus-visible:brightness-115",
                    selected === i + 1 && "ring-2 ring-white",
                )}
            >
                {war?.result ? LETTER[war.result] : i + 1}
            </svelte:element>
        </li>
    {/each}
</ol>
