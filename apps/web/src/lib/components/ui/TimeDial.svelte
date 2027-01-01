<script lang="ts">
    import { cn } from "#lib/utils.js";
    import { AngleSlider } from "@ark-ui/svelte/angle-slider";

    const HOUR = 60;
    const STOPS = [5, 10, 15, 30, HOUR, 2 * HOUR, 3 * HOUR, 4 * HOUR, 6 * HOUR, 8 * HOUR, 12 * HOUR, 24 * HOUR];
    const STEP = 360 / STOPS.length;

    let {
        value = $bindable(),
        label,
        valueText,
        disabled = false,
        class: className,
        id,
        "aria-describedby": describedBy,
    }: {
        value: number;
        label: string;
        valueText: string;
        disabled?: boolean;
        class?: string;
        id?: string;
        "aria-describedby"?: string;
    } = $props();

    const index = $derived(STOPS.reduce((best, stop, i) => (Math.abs(stop - value) < Math.abs(STOPS[best] - value) ? i : best), 0));

    function onkeydowncapture(event: KeyboardEvent) {
        const last = STOPS.length - 1;
        const next = {
            ArrowLeft: index - 1,
            ArrowDown: index - 1,
            ArrowRight: index + 1,
            ArrowUp: index + 1,
            Home: 0,
            End: last,
        }[event.key];
        if (next === undefined || disabled) return;
        // Ark counts degrees from the top, where our last stop is, so its own keys can't get there.
        event.preventDefault();
        event.stopPropagation();
        value = STOPS[Math.min(last, Math.max(0, next))];
    }
</script>

<AngleSlider.Root
    ids={{ thumb: id }}
    bind:value={() => (index + 1) * STEP, (angle) => (value = STOPS.at((Math.round(angle / STEP) % STOPS.length) - 1)!)}
    {disabled}
    {onkeydowncapture}
    class={cn("size-48 shrink-0 data-disabled:opacity-50", className)}
>
    <AngleSlider.Control class="relative size-full cursor-pointer overflow-hidden rounded-full bg-taupe-800 data-disabled:cursor-not-allowed">
        <svg viewBox="0 0 100 100" class="pointer-events-none absolute inset-0 -rotate-90 text-taupe-700/60" aria-hidden="true">
            <circle
                cx="50"
                cy="50"
                r="25"
                fill="none"
                stroke="currentColor"
                stroke-width="50"
                pathLength={STOPS.length}
                stroke-dasharray="{index + 1} {STOPS.length}"
                class="transition-[stroke-dasharray] duration-250 ease-smooth"
            />
        </svg>
        <AngleSlider.Thumb
            aria-label={label}
            aria-valuetext={valueText}
            aria-describedby={describedBy}
            class="group pointer-events-none absolute inset-x-0 top-0 mx-auto flex h-1/2 w-9 origin-bottom flex-col items-center pt-1.5 transition-[rotate] duration-250 ease-smooth outline-none"
        >
            <span class="size-9 shrink-0 rounded-full bg-taupe-100 group-focus-visible:ring-4 group-focus-visible:ring-taupe-400/40"></span>
            <span class="w-0.5 flex-1 bg-taupe-100"></span>
        </AngleSlider.Thumb>
        <span class="pointer-events-none absolute inset-0 m-auto size-2.5 rounded-full bg-taupe-100"></span>
        <AngleSlider.MarkerGroup class="pointer-events-none absolute inset-0" aria-hidden="true">
            {#each STOPS as stop, i (stop)}
                {const angle = $derived((i + 1) * STEP)}
                <AngleSlider.Marker value={angle} class="absolute inset-0 flex justify-center pt-1.5">
                    <span
                        style:rotate="{-angle}deg"
                        class="grid size-9 place-items-center text-xs font-medium tabular-nums transition-colors duration-250 {i === index
                            ? 'text-taupe-950'
                            : 'text-taupe-300'}"
                    >
                        {stop < HOUR ? `${stop}m` : `${stop / HOUR}h`}
                    </span>
                </AngleSlider.Marker>
            {/each}
        </AngleSlider.MarkerGroup>
    </AngleSlider.Control>
</AngleSlider.Root>
