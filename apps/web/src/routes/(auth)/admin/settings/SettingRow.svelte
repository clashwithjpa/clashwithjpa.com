<script lang="ts">
    import type { Component, Snippet } from "svelte";

    let { icon: Icon, title, description, children }: { icon: Component; title: string; description: string; children: Snippet } = $props();
</script>

<div class="flex min-h-10 items-center gap-3">
    <Icon class="size-6 shrink-0 text-taupe-400" />
    <div class="min-w-0 flex-1">
        <h3 class="text-sm font-medium text-taupe-100">{title}</h3>
        <p class="text-xs text-taupe-400">{description}</p>
    </div>
    {@render children()}
</div>
