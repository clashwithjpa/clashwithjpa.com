<script lang="ts">
    import Button from "#lib/components/ui/Button.svelte";
    import { FIELD } from "#lib/components/ui/input/field.js";
    import Markdown from "#lib/components/ui/Markdown.svelte";
    import { TONE_TEXT } from "#lib/components/ui/tones.js";
    import { cn } from "#lib/utils.js";
    import { overlayScrollbar } from "#lib/utils/overlayScrollbar.js";
    import { tick, type Component } from "svelte";
    import SolarEye from "~icons/solar/eye-bold-duotone";
    import SolarList from "~icons/solar/list-unordered-linear";
    import SolarPen from "~icons/solar/pen-bold-duotone";
    import SolarTextBold from "~icons/solar/text-bold-linear";
    import SolarTextItalic from "~icons/solar/text-italic-linear";

    let { value = $bindable(""), label, max, placeholder = "" }: { value?: string; label: string; max: number; placeholder?: string } = $props();

    const id = $props.id();
    let previewing = $state(false);
    let field = $state<HTMLTextAreaElement>();

    async function toggle() {
        previewing = !previewing;
        if (previewing) return;
        await tick();
        field?.focus();
    }

    function edit(from: number, to: number, text: string, start: number, end: number) {
        if (!field || value.length - (to - from) + text.length > max) return;
        field.setRangeText(text, from, to);
        value = field.value;
        field.focus();
        field.setSelectionRange(start, end);
    }

    function wrap(mark: string) {
        if (!field) return;
        const { selectionStart: from, selectionEnd: to } = field;
        const text = value.slice(from, to);
        const size = mark.length;
        const count = (side: string | undefined) => side?.length ?? 0;
        const before = count(value.slice(0, from).match(/\*+$/)?.[0]);
        const after = count(value.slice(to).match(/^\*+/)?.[0]);
        const on = [before, after].every((stars) => stars === size || stars === 3);
        if (on) edit(from - size, to + size, text, from - size, to - size);
        else edit(from, to, mark + text + mark, from + size, to + size);
    }

    function list() {
        if (!field) return;
        const { selectionStart, selectionEnd } = field;
        const from = value.lastIndexOf("\n", selectionStart - 1) + 1;
        const end = value.indexOf("\n", selectionEnd);
        const to = end < 0 ? value.length : end;
        const lines = value.slice(from, to).split("\n");
        const on = lines.every((line) => line.startsWith("- "));
        const text = lines.map((line) => (on ? line.slice(2) : `- ${line}`)).join("\n");
        edit(from, to, text, from + text.length, from + text.length);
    }

    function onkeydown(event: KeyboardEvent) {
        const mark = (event.ctrlKey || event.metaKey) && { b: "**", i: "*" }[event.key.toLowerCase()];
        if (!mark) return;
        event.preventDefault();
        wrap(mark);
    }

    const tools: { label: string; icon: Component; run: () => void }[] = [
        { label: "Bold", icon: SolarTextBold, run: () => wrap("**") },
        { label: "Italic", icon: SolarTextItalic, run: () => wrap("*") },
        { label: "List", icon: SolarList, run: list },
    ];
</script>

<div class="relative flex flex-col gap-1.5">
    <div class="flex h-8 items-center gap-0.5">
        <label for={id} class="mr-auto text-sm font-medium text-taupe-200">{label}</label>
        {#if !previewing}
            {#each tools as { label: name, icon: Icon, run } (name)}
                <Button variant="ghost" size="icon" class="size-8" tooltip={name} onclick={run}><Icon /></Button>
            {/each}
        {/if}
        <Button variant="ghost" size="sm" class="px-2.5" disabled={!previewing && !value.trim()} aria-pressed={previewing} onclick={toggle}>
            {#if previewing}<SolarPen class="size-4" />Write{:else}<SolarEye class="size-4" />Preview{/if}
        </Button>
    </div>
    {#if previewing}
        <div
            {@attach overlayScrollbar}
            class="max-h-60 min-h-16 overflow-y-auto rounded-2xl bg-taupe-800/50 px-4 py-2.5"
            role="region"
            aria-label="Preview"
        >
            <Markdown text={value} />
        </div>
    {/if}
    <textarea
        {id}
        bind:this={field}
        {@attach overlayScrollbar}
        bind:value
        hidden={previewing}
        maxlength={max}
        {placeholder}
        {onkeydown}
        class={cn(FIELD, "field-sizing-content h-auto max-h-60 min-h-16 resize-none px-4 py-2.5")}></textarea>
    {#if value.length > max * 0.8}
        <span class={cn("text-xs tabular-nums", TONE_TEXT[value.length >= max ? "red" : "amber"])}>{value.length}/{max}</span>
    {/if}
</div>
