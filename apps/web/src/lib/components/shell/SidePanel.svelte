<script lang="ts">
    import { onDestroy, untrack, type Snippet } from "svelte";
    import { sidePanel } from "./sidePanel.svelte";

    interface Props {
        title?: string;
        description?: string;
        lead?: Snippet;
        sub?: Snippet;
        stacked?: boolean;
        onClose?: () => void;
        children: Snippet;
    }
    let { title, description, lead, sub, stacked = false, onClose, children }: Props = $props();

    export function open(key?: string) {
        sidePanel.open({ key: key ?? null, title, description, lead, sub, content: children, onClose }, stacked);
    }

    export function close() {
        sidePanel.close(children);
    }

    export function isOpenFor(key: string) {
        return sidePanel.isOpenFor(children, key);
    }

    $effect(() => {
        const next = [title, description] as const;
        untrack(() => sidePanel.retitle(children, ...next));
    });

    onDestroy(close);
</script>
