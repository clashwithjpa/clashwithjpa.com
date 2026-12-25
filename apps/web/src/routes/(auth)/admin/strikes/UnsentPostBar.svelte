<script lang="ts">
    import Button from "#lib/components/ui/Button.svelte";
    import Spinner from "#lib/components/ui/Spinner.svelte";
    import { TONE_TEXT } from "#lib/components/ui/tones.js";
    import { listNames } from "#lib/utils/names.js";
    import { slide } from "svelte/transition";
    import SolarDanger from "~icons/solar/danger-triangle-bold-duotone";
    import SolarPlain from "~icons/solar/plain-bold-duotone";
    import type { UnsentPost } from "./strikes";

    let { post, onSend }: { post: UnsentPost; onSend: (post: UnsentPost) => Promise<unknown> } = $props();

    let sending = $state(false);

    async function send() {
        sending = true;
        await onSend(post);
        sending = false;
    }
</script>

<div class="flex items-center gap-3 rounded-2xl bg-taupe-900 py-2 pr-2 pl-3" role="status" transition:slide={{ duration: 200 }}>
    <SolarDanger class="size-5 shrink-0 {TONE_TEXT.amber}" />
    <p class="min-w-0 flex-1 text-sm text-taupe-100">
        {post.kind === "strikes" ? "Strikes" : "Reminder"} for {listNames(post.players)} didn't reach Discord
        <span class="block text-xs text-taupe-400">{post.error ?? "Sending was cut off"}</span>
    </p>
    <Button size="sm" disabled={sending} onclick={send}>
        {#if sending}<Spinner class="size-4" />{:else}<SolarPlain class="size-4" />{/if}Try again
    </Button>
</div>
