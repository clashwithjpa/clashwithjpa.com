<script lang="ts" module>
    export type PostAction = "share" | "copy" | "edit" | "delete" | "report" | "pin" | "hide";
</script>

<script lang="ts">
    import ActionMenu from "#lib/components/ui/ActionMenu.svelte";
    import SolarCopy from "~icons/solar/copy-linear";
    import SolarEyeClosed from "~icons/solar/eye-closed-bold-duotone";
    import SolarFlag from "~icons/solar/flag-bold-duotone";
    import SolarLink from "~icons/solar/link-round-angle-linear";
    import SolarPenNewSquare from "~icons/solar/pen-new-square-bold-duotone";
    import SolarPin from "~icons/solar/pin-bold-duotone";
    import SolarPinOff from "~icons/solar/pin-off-bold-duotone";
    import SolarTrashBinTrash from "~icons/solar/trash-bin-trash-bold-duotone";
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
        onAction: (action: PostAction) => void;
    } = $props();
    const actions = $derived([
        { label: "Copy post link", value: "share" as const, icon: SolarLink },
        { label: "Copy Clash link", value: "copy" as const, icon: SolarCopy },
        ...(post.mine
            ? [{ label: "Edit post", value: "edit" as const, icon: SolarPenNewSquare }]
            : [{ label: "Report post", value: "report" as const, icon: SolarFlag }]),
        ...(canReview
            ? [
                  { label: post.pinnedAt ? "Unpin post" : "Pin post", value: "pin" as const, icon: post.pinnedAt ? SolarPinOff : SolarPin },
                  { label: "Hide post", value: "hide" as const, icon: SolarEyeClosed, tone: "danger" as const },
              ]
            : []),
        ...(post.mine ? [{ label: "Delete post", value: "delete" as const, icon: SolarTrashBinTrash, tone: "danger" as const }] : []),
    ]);
</script>

<ActionMenu
    label="Post actions for {post.title}"
    items={actions.map((action) => ({ ...action, disabled: busy && action.value !== "copy" && action.value !== "share" }))}
    onSelect={onAction}
/>
