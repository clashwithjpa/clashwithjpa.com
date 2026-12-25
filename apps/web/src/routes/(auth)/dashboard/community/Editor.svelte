<script lang="ts">
    import SidePanel from "#lib/components/shell/SidePanel.svelte";
    import type { Post } from "./community";
    import PostForm from "./PostForm.svelte";

    let { onSaved }: { onSaved: (kind: Post["kind"]) => void } = $props();
    let sidebar = $state<SidePanel>();
    let initial = $state<Post | null>(null);

    export function open(post: Post | null = null) {
        initial = post;
        sidebar?.open(post ? String(post.id) : "share");
    }
</script>

<SidePanel
    bind:this={sidebar}
    title={initial ? "Edit post" : "Share with the community"}
    description={initial ? initial.title : "An army or a base layout from Clash of Clans."}
>
    {#key initial?.id}
        <PostForm
            {initial}
            onCancel={() => sidebar?.close()}
            onSaved={(kind) => {
                sidebar?.close();
                onSaved(kind);
            }}
        />
    {/key}
</SidePanel>
