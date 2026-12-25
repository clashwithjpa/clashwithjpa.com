<!-- Serves every `data-tip` element. `data-tip-tap` opens it on tap too. -->
<script lang="ts">
    import { Portal } from "@ark-ui/svelte/portal";
    import { Tooltip } from "@ark-ui/svelte/tooltip";
    import { TOOLTIP } from "./popup";

    const OPEN_DELAY = 300;
    const WARM = 250;

    const uid = $props.id();
    let anchor = $state.raw<HTMLElement | null>(null);
    let text = $state("");
    let open = $state(false);
    let timer: ReturnType<typeof setTimeout> | undefined;
    let closedAt = 0;

    function anchorRect() {
        if (!anchor) return null;
        const box = anchor.getBoundingClientRect();
        const range = document.createRange();
        range.selectNodeContents(anchor);
        const content = range.getBoundingClientRect();
        const left = Math.max(box.left, content.left);
        const right = Math.min(box.right, content.right);
        return right > left ? { x: left, y: box.y, width: right - left, height: box.height } : box;
    }

    function show(el: HTMLElement, delay: number) {
        clearTimeout(timer);
        timer = setTimeout(() => {
            text = el.dataset.tip ?? "";
            if (!text || !el.isConnected) return;
            anchor = el;
            el.setAttribute("aria-describedby", uid);
            open = true;
        }, delay);
    }

    function hide() {
        clearTimeout(timer);
        if (!open) return;
        anchor?.removeAttribute("aria-describedby");
        open = false;
        closedAt = Date.now();
    }

    $effect(() => {
        let over: HTMLElement | null = null;
        const find = (target: EventTarget | null) => (target instanceof Element ? target.closest<HTMLElement>("[data-tip]") : null);
        const enter = (event: PointerEvent) => {
            if (event.pointerType !== "mouse") return;
            const el = find(event.target);
            if (el === over) return;
            over = el;
            hide();
            if (el) show(el, Date.now() - closedAt < WARM ? 0 : OPEN_DELAY);
        };
        const focus = (event: FocusEvent) => {
            const el = find(event.target);
            if (el?.matches(":focus-visible")) show(el, 0);
        };
        const tap = (event: MouseEvent) => {
            const el = find(event.target);
            if (el && "tipTap" in el.dataset) show(el, 0);
        };
        const leave = () => {
            over = null;
            hide();
        };

        const options = { capture: true, passive: true };
        document.addEventListener("pointerover", enter, options);
        document.addEventListener("focusin", focus, options);
        document.addEventListener("focusout", hide, options);
        document.addEventListener("pointerdown", hide, options);
        document.addEventListener("click", tap, options);
        document.addEventListener("scroll", hide, options);
        document.documentElement.addEventListener("pointerleave", leave);
        return () => {
            clearTimeout(timer);
            document.removeEventListener("pointerover", enter, options);
            document.removeEventListener("focusin", focus, options);
            document.removeEventListener("focusout", hide, options);
            document.removeEventListener("pointerdown", hide, options);
            document.removeEventListener("click", tap, options);
            document.removeEventListener("scroll", hide, options);
            document.documentElement.removeEventListener("pointerleave", leave);
        };
    });
</script>

{#key anchor}
    <Tooltip.Root {open} ids={{ content: uid }} positioning={{ placement: "top", gutter: 8, getAnchorRect: anchorRect }} lazyMount unmountOnExit>
        <Portal>
            <Tooltip.Positioner>
                <Tooltip.Content class={TOOLTIP}>{text}</Tooltip.Content>
            </Tooltip.Positioner>
        </Portal>
    </Tooltip.Root>
{/key}
