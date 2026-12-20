<script lang="ts">
    import Popup from "#lib/components/ui/Popup.svelte";
    import TablerDots from "~icons/tabler/dots";
    import TablerEdit from "~icons/tabler/edit";
    import TablerEyeOff from "~icons/tabler/eye-off";
    import TablerFlag from "~icons/tabler/flag";
    import TablerPin from "~icons/tabler/pin";
    import TablerPinnedOff from "~icons/tabler/pinned-off";
    import TablerTrash from "~icons/tabler/trash";
    import type { Post } from "./community";

    let {
        post,
        canReview,
        busy,
        onAction,
    }: {
        post: Post;
        canReview: boolean;
        busy: boolean;
        onAction: (action: "edit" | "delete" | "report" | "pin" | "hide") => void;
    } = $props();
    let open = $state(false);
    const actions = $derived([
        ...(post.mine
            ? ([
                  { label: "Edit post", value: "edit", icon: TablerEdit },
                  { label: "Delete post", value: "delete", icon: TablerTrash },
              ] as const)
            : ([{ label: "Report post", value: "report", icon: TablerFlag }] as const)),
        ...(canReview
            ? ([
                  { label: post.pinnedAt ? "Unpin post" : "Pin post", value: "pin", icon: post.pinnedAt ? TablerPinnedOff : TablerPin },
                  { label: "Hide post", value: "hide", icon: TablerEyeOff },
              ] as const)
            : []),
    ]);
</script>

<Popup
    bind:open
    placement="bottom-end"
    title="Post actions"
    class="grid size-9 place-items-center rounded-lg text-stone-400 transition-colors hover:bg-stone-800 hover:text-stone-100 focus-visible:ring-2 focus-visible:ring-stone-400"
    contentClass="flex min-w-44 flex-col gap-1 p-1.5"
>
    {#snippet trigger()}<TablerDots class="size-5" /><span class="sr-only">Post actions for {post.title}</span>{/snippet}
    {#each actions as action (action.value)}
        <button
            type="button"
            disabled={busy}
            class="flex cursor-pointer items-center gap-2.5 rounded-md px-3 py-2.5 text-sm hover:bg-stone-800 disabled:opacity-50 {action.value ===
                'delete' || action.value === 'hide'
                ? 'text-red-300'
                : 'text-stone-200'}"
            onclick={() => {
                open = false;
                onAction(action.value);
            }}
        >
            <action.icon class="size-4" />{action.label}
        </button>
    {/each}
</Popup>
