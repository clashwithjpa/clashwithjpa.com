<script lang="ts">
    import type { Snippet } from "svelte";
    import Dialog from "./Dialog.svelte";

    let {
        open = $bindable(false),
        children,
        ...rest
    }: {
        open?: boolean;
        children?: Snippet;
        title: string;
        description: string;
        confirmText?: string;
        cancelText?: string;
        tone?: "success" | "danger" | "warning";
        onConfirm: () => unknown;
        class?: string;
    } = $props();
</script>

<Dialog bind:open alert trigger={children} {...rest} />
