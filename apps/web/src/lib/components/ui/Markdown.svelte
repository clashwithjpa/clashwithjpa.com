<script lang="ts">
    import { TONE_TEXT } from "#lib/components/ui/tones.js";
    import { cn } from "#lib/utils.js";
    import { fromMarkdown } from "mdast-util-from-markdown";
    import type { Snippet } from "svelte";

    let { text, plain, class: className = "" }: { text: string; plain?: Snippet<[string]>; class?: string } = $props();
    type Node = { type: string; children?: Node[]; value?: string; ordered?: boolean | null; start?: number | null };
    const tree = $derived(fromMarkdown(text));
    const elements: Record<string, string> = { paragraph: "p", strong: "strong", emphasis: "em", listItem: "li" };
</script>

{#snippet render(nodes: Node[], depth: number)}
    {#each nodes as node, i (i)}
        {#if node.type === "text"}
            {#if plain}{@render plain(node.value ?? "")}{:else}{node.value}{/if}
        {:else if node.type === "break"}<br />
        {:else if depth < 8 && node.type === "list"}
            {#if node.ordered}<ol start={node.start ?? 1} class="list-decimal pl-5">{@render render(node.children ?? [], depth + 1)}</ol>
            {:else}<ul class="list-disc pl-5">{@render render(node.children ?? [], depth + 1)}</ul>{/if}
        {:else if depth < 8 && Object.hasOwn(elements, node.type)}
            <svelte:element this={elements[node.type]}>{@render render(node.children ?? [], depth + 1)}</svelte:element>
        {:else}<span class={TONE_TEXT.amber}>Unsupported formatting</span>{/if}
    {/each}
{/snippet}
<div class={cn("space-y-2 text-sm wrap-anywhere whitespace-pre-wrap text-taupe-300 [&_strong]:text-taupe-100", className)}>
    {@render render(tree.children, 1)}
</div>
