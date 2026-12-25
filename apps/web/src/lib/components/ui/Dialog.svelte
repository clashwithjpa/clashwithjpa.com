<script lang="ts">
    import Dock from "#lib/components/dock/Dock.svelte";
    import { dock } from "#lib/components/dock/dock.svelte.js";
    import Button from "#lib/components/ui/Button.svelte";
    import Drawer from "#lib/components/ui/mobile/Drawer.svelte";
    import { cn } from "#lib/utils.js";
    import { overlayScrollbar } from "#lib/utils/overlayScrollbar.js";
    import { compact } from "#lib/utils/viewport.svelte.js";
    import { Dialog } from "@ark-ui/svelte/dialog";
    import { Portal } from "@ark-ui/svelte/portal";
    import type { Snippet } from "svelte";
    import SolarClose from "~icons/solar/close-linear";
    import Spinner from "./Spinner.svelte";

    let {
        open = $bindable(false),
        children,
        title,
        description = "",
        trigger,
        confirmText = "Confirm",
        cancelText = "Cancel",
        tone = "success",
        alert = false,
        confirmDisabled = false,
        onClose,
        onConfirm,
        class: className = "",
    }: {
        open?: boolean;
        children?: Snippet;
        title: string;
        description?: string;
        trigger?: Snippet;
        confirmText?: string;
        cancelText?: string;
        tone?: "success" | "danger" | "warning";
        alert?: boolean;
        confirmDisabled?: boolean;
        onClose?: () => void;
        /** Return `false` to keep the dialog open. */
        onConfirm: () => unknown;
        class?: string;
    } = $props();

    const id = $props.id();
    let pending = $state(false);

    $effect(() => {
        if (open && !compact.current) return dock.open(id);
    });

    async function confirm() {
        if (pending) return;
        pending = true;
        try {
            if ((await onConfirm()) !== false) open = false;
        } finally {
            pending = false;
        }
    }
</script>

{#snippet actions()}
    <Button variant="base" disabled={pending} onclick={() => (open = false)}>{cancelText}</Button>
    <Button variant={tone} disabled={pending || confirmDisabled} onclick={confirm}>
        {#if pending}<Spinner class="size-4" />{/if}
        {confirmText}
    </Button>
{/snippet}

{#if trigger}
    <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
    <div class={cn("contents", className)} onclick={() => (open = true)}>{@render trigger()}</div>
{/if}

{#if compact.current}
    <Drawer bind:open {title} {description} {onClose} footer={actions} hushed={pending}>
        {@render children?.()}
    </Drawer>
{:else}
    <Dialog.Root
        bind:open
        role={alert ? "alertdialog" : "dialog"}
        onExitComplete={onClose}
        onInteractOutside={(event) => {
            if ((event.detail.target as Element | null)?.closest("[data-scrollbar]")) event.preventDefault();
        }}
        lazyMount
        unmountOnExit
    >
        <Portal>
            <!-- Same layer as the content, or it sits behind an already open dialog. -->
            <Dialog.Backdrop
                class="pointer-events-auto fixed inset-0 z-9999 bg-taupe-950/70 duration-200 data-[state=closed]:pointer-events-none data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:animate-in data-[state=open]:fade-in-0"
            />
            <Dialog.Positioner class="fixed inset-0 z-9999">
                <div
                    {@attach overlayScrollbar}
                    class={cn("grid size-full place-items-center overflow-y-auto px-4 py-25", open && "pointer-events-auto")}
                >
                    <Dialog.Content
                        class="relative flex w-full max-w-md flex-col gap-5 rounded-4xl bg-taupe-900 p-6 shadow-2xl shadow-black/50 outline-none data-[state=closed]:animate-out data-[state=closed]:duration-150 data-[state=closed]:fade-out-0 data-[state=closed]:zoom-out-97 data-[state=open]:animate-in data-[state=open]:duration-300 data-[state=open]:ease-smooth data-[state=open]:fade-in-0 data-[state=open]:slide-in-from-bottom-6"
                    >
                        <Dock surface={id} hushed={pending} />
                        <div class="flex items-start justify-between gap-4">
                            <div class="flex min-w-0 flex-col gap-1.5">
                                <Dialog.Title class="text-xl font-semibold text-taupe-50">{title}</Dialog.Title>
                                {#if description}
                                    <Dialog.Description class="text-sm text-taupe-300">{description}</Dialog.Description>
                                {/if}
                            </div>
                            <Button variant="ghost" size="icon" class="-mt-1 -mr-1" aria-label="Close" onclick={() => (open = false)}>
                                <SolarClose />
                            </Button>
                        </div>
                        {@render children?.()}
                        <div class="flex justify-end gap-2">{@render actions()}</div>
                    </Dialog.Content>
                </div>
            </Dialog.Positioner>
        </Portal>
    </Dialog.Root>
{/if}
