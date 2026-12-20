<script lang="ts">
    import Button from "#lib/components/ui/Button.svelte";
    import TablerX from "~icons/tabler/x";

    let imageDialog: HTMLDialogElement;
    let image = $state("");
    let title = $state("");
    let zoom = $state(false);
    let failed = $state(false);

    export function open(url: string, label: string) {
        image = url;
        title = label;
        zoom = false;
        failed = false;
        imageDialog.showModal();
    }
</script>

<dialog
    bind:this={imageDialog}
    aria-label="Base layout"
    class="fixed m-auto max-h-[95dvh] max-w-[96vw] rounded-lg bg-stone-950 text-stone-100 backdrop:bg-black/80"
    onclose={() => (image = "")}
>
    <div class="sticky top-0 left-0 flex justify-end gap-2 bg-stone-900 p-2">
        <Button size="sm" disabled={failed} onclick={() => (zoom = !zoom)}>{zoom ? "Fit image" : "Zoom in"}</Button><Button
            size="icon"
            aria-label="Close image"
            onclick={() => imageDialog.close()}
        >
            <TablerX />
        </Button>
    </div>
    {#if failed}<p role="alert" class="p-6 text-sm text-stone-300">This image is unavailable.</p>{:else if image}<button
            class={zoom ? "block w-max cursor-zoom-out" : "block cursor-zoom-in"}
            onclick={() => (zoom = !zoom)}
        >
            <img
                src={image}
                onerror={() => (failed = true)}
                alt={title}
                class={zoom ? "max-w-none min-w-[150vw]" : "max-h-[80dvh] max-w-[94vw] object-contain"}
            />
        </button>{/if}
</dialog>
