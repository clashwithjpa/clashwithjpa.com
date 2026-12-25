<script lang="ts">
    interface Props {
        width: number;
        min: number;
        max: () => number;
        label: string;
        tight?: boolean;
        onCommit: (width: number) => void;
        onReset: () => void;
    }
    let { width = $bindable(), min, max, label, tight = false, onCommit, onReset }: Props = $props();

    let drag = $state.raw<{ x: number; width: number } | null>(null);

    const fit = (value: number) => Math.round(Math.max(min, Math.min(value, max())));

    function start(event: PointerEvent & { currentTarget: HTMLElement }) {
        if (event.button !== 0) return;
        event.currentTarget.setPointerCapture(event.pointerId);
        drag = { x: event.clientX, width: fit(width) };
    }

    function move(event: PointerEvent) {
        if (drag) width = fit(drag.width + drag.x - event.clientX);
    }

    function end(event: PointerEvent) {
        if (drag && event.clientX !== drag.x) onCommit(width);
        drag = null;
    }

    function nudge(event: KeyboardEvent) {
        const step = { ArrowLeft: 16, ArrowRight: -16 }[event.key];
        if (!step) return;
        event.preventDefault();
        width = fit(fit(width) + step);
        onCommit(width);
    }
</script>

<!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions -->
<div
    role="separator"
    tabindex="0"
    aria-orientation="vertical"
    aria-label={label}
    aria-valuenow={fit(width)}
    aria-valuemin={min}
    aria-valuemax={Math.round(max())}
    data-dragging={drag ? "" : undefined}
    class="group relative z-10 flex w-2 shrink-0 cursor-col-resize touch-none items-center justify-center outline-none select-none before:absolute before:inset-y-0 before:left-0 {tight
        ? 'before:right-0'
        : 'before:-right-2'}"
    onpointerdown={start}
    onpointermove={move}
    onpointerup={end}
    onpointercancel={end}
    onkeydown={nudge}
    ondblclick={onReset}
>
    <div
        class="h-10 w-1 rounded-full bg-taupe-700 opacity-0 transition-opacity duration-200 group-hover:opacity-100 group-focus-visible:opacity-100 group-data-dragging:opacity-100"
    ></div>
</div>
