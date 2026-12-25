<script module lang="ts">
    /* oxlint-disable typescript/no-explicit-any */
    import * as allThemes from "@uiw/codemirror-themes-all";

    export const themesMap = Object.entries(allThemes).reduce(
        (acc, [key, value]) => {
            if (
                key !== "default" &&
                typeof value === "object" &&
                value !== null &&
                !key.endsWith("Init") &&
                !key.endsWith("Settings") &&
                !key.endsWith("Style") &&
                !key.toLowerCase().includes("color") &&
                !key.startsWith("default")
            ) {
                acc[key] = value;
            }
            return acc;
        },
        {} as Record<string, any>,
    );

    export const themeOptions = [
        { label: "Default", value: "" },
        ...Object.keys(themesMap).map((k) => ({
            label: k
                .replace(/([A-Z])/g, " $1")
                .replace(/^./, (str) => str.toUpperCase())
                .trim(),
            value: k,
        })),
    ];
</script>

<script lang="ts">
    /* oxlint-disable typescript/no-explicit-any */
    import { carta } from "#lib/carta.js";
    import Button from "#lib/components/ui/Button.svelte";
    import ConfirmationDialog from "#lib/components/ui/ConfirmationDialog.svelte";
    import Select from "#lib/components/ui/Select.svelte";
    import Spinner from "#lib/components/ui/Spinner.svelte";
    import Tabs from "#lib/components/ui/Tabs.svelte";
    import { TONE_TEXT } from "#lib/components/ui/tones.js";
    import { toast } from "#lib/toast.js";
    import { overlayScrollbar } from "#lib/utils/overlayScrollbar.js";
    import { compact } from "#lib/utils/viewport.svelte.js";
    import { PUBLIC_SERVER_URL } from "$app/env/public";
    import { beforeNavigate, goto } from "$app/navigation";
    import { FileUpload } from "@ark-ui/svelte/file-upload";
    import { Splitter } from "@ark-ui/svelte/splitter";
    import { acceptCompletion, type CompletionContext, type CompletionResult } from "@codemirror/autocomplete";
    import { indentLess, indentMore } from "@codemirror/commands";
    import { markdown, markdownLanguage } from "@codemirror/lang-markdown";
    import { indentUnit } from "@codemirror/language";
    import { Compartment, EditorSelection, EditorState, Prec, type Extension } from "@codemirror/state";
    import { highlightTrailingWhitespace, keymap, lineNumbers } from "@codemirror/view";
    import { PreRendered } from "carta-md";
    import { basicSetup, EditorView } from "codemirror";
    import emojilib from "emojilib";
    import * as prettierPluginMarkdown from "prettier/plugins/markdown";
    import * as prettier from "prettier/standalone";
    import { onMount, untrack, type Component, type ComponentProps } from "svelte";
    import SolarSection from "~icons/solar/add-square-linear";
    import SolarDiskette from "~icons/solar/diskette-bold-duotone";
    import SolarEye from "~icons/solar/eye-bold-duotone";
    import SolarGalleryAdd from "~icons/solar/gallery-plus-linear";
    import SolarLink from "~icons/solar/link-linear";
    import SolarNumbered from "~icons/solar/list-ordered-linear";
    import SolarList from "~icons/solar/list-unordered-linear";
    import SolarPen2 from "~icons/solar/pen-2-bold-duotone";
    import SolarQuote from "~icons/solar/quote-linear";
    import SolarTextBold from "~icons/solar/text-bold-linear";
    import SolarHeading from "~icons/solar/text-heading-linear";
    import SolarTextItalic from "~icons/solar/text-italic-linear";

    const emojiCompletions = Object.entries(emojilib).flatMap(([emoji, aliases]) =>
        aliases.map((alias) => ({
            label: `:${alias}:`,
            detail: emoji,
            apply: emoji,
            type: "text",
            boost: alias === aliases[0] ? 2 : 1,
        })),
    );

    function emojiCompletionSource(context: CompletionContext): CompletionResult | null {
        const word = context.matchBefore(/:\w*/);
        if (!word) return null;
        if (word.from == word.to && !context.explicit) return null;

        return {
            from: word.from,
            options: emojiCompletions,
            validFor: /^:\w*$/,
        };
    }

    let {
        title,
        value,
        onSave,
    }: {
        title: string;
        value: string;
        onSave: (markdown: string) => Promise<boolean>;
    } = $props();

    // The editor only knows \n, so CRLF would count as an edit.
    let doc = $state(untrack(() => value.replace(/\r\n?/g, "\n")));
    let savedDoc = $state(untrack(() => doc));
    const hasChanges = $derived(doc !== savedDoc);
    let pane = $state<"write" | "preview">("write");
    let uploading = $state(0);

    let pendingNavigation = $state<string | null>(null);
    let allowNavigation = $state(false);
    let showConfirmDialog = $state(false);

    beforeNavigate((navigation) => {
        if (hasChanges && !allowNavigation && !navigation.shallow) {
            navigation.cancel();
            pendingNavigation = navigation.to?.url.href || null;
            if (pendingNavigation) {
                showConfirmDialog = true;
            }
        }
    });

    onMount(() => {
        const handleBeforeUnload = (e: BeforeUnloadEvent) => {
            if (hasChanges) {
                e.preventDefault();
                e.returnValue = "";
                return "";
            }
        };
        window.addEventListener("beforeunload", handleBeforeUnload);
        return () => window.removeEventListener("beforeunload", handleBeforeUnload);
    });

    function proceedNavigation() {
        if (pendingNavigation) {
            allowNavigation = true;
            goto(pendingNavigation);
        }
    }

    let editorRef: HTMLDivElement;
    let editor: EditorView;
    let previewHtml = $state("");

    const themeCompartment = new Compartment();

    let currentTheme = $state("");

    const siteTheme: Extension = [
        Prec.highest(
            EditorView.theme({
                "&": { backgroundColor: "transparent" },
                ".cm-gutters": { backgroundColor: "transparent", border: "none" },
                ".cm-activeLine, .cm-activeLineGutter": { backgroundColor: "color-mix(in oklab, var(--color-taupe-800) 60%, transparent)" },
            }),
        ),
        themesMap["vscodeDark"],
    ];
    const themeExtension = (name: string): Extension => themesMap[name] ?? siteTheme;

    async function updatePreview(doc: string) {
        previewHtml = await carta.render(doc);
    }

    $effect(() => {
        updatePreview(doc);
    });

    $effect(() => {
        if (editor) {
            editor.dispatch({
                effects: themeCompartment.reconfigure(themeExtension(currentTheme)),
            });
        }
    });

    let previewScroller: HTMLElement | null = null;
    let scrollLock: "editor" | "preview" | null = null;
    let scrollFrame = 0;

    function syncScroll(from: HTMLElement, to: HTMLElement, source: "editor" | "preview") {
        if (scrollLock && scrollLock !== source) return;
        scrollLock = source;
        if (scrollFrame) return;

        scrollFrame = requestAnimationFrame(() => {
            scrollFrame = 0;
            const fromMax = from.scrollHeight - from.clientHeight;
            const toMax = to.scrollHeight - to.clientHeight;
            if (fromMax > 0 && toMax > 0) {
                const target = Math.round((from.scrollTop / fromMax) * toMax);
                if (target !== Math.round(to.scrollTop)) to.scrollTop = target;
            }
            // Release only after the echoed scroll event on `to` has been dispatched
            requestAnimationFrame(() => {
                if (scrollLock === source) scrollLock = null;
            });
        });
    }

    function attachPreviewScroll(node: HTMLDivElement) {
        previewScroller = node;
        const onScroll = () => {
            if (editor) syncScroll(node, editor.scrollDOM, "preview");
        };
        node.addEventListener("scroll", onScroll, { passive: true });
        return () => {
            node.removeEventListener("scroll", onScroll);
            previewScroller = null;
        };
    }

    function createEditorState() {
        return EditorState.create({
            doc,
            extensions: [
                basicSetup,
                markdown(),
                markdownLanguage.data.of({ autocomplete: emojiCompletionSource }),
                indentUnit.of("    "),
                EditorState.tabSize.of(4),
                lineNumbers(),
                highlightTrailingWhitespace(),
                keymap.of([
                    {
                        key: "Tab",
                        run: (view) => {
                            if (acceptCompletion(view)) return true;
                            if (view.state.selection.ranges.some((r) => !r.empty)) {
                                return indentMore(view);
                            }
                            view.dispatch(view.state.replaceSelection("    "));
                            return true;
                        },
                        shift: indentLess,
                    },
                    {
                        key: "Mod-s",
                        preventDefault: true,
                        run: () => {
                            void handleSave();
                            return true;
                        },
                    },
                ]),
                themeCompartment.of(themeExtension(currentTheme)),
                EditorView.domEventHandlers({
                    drop: (event, view) => {
                        const files = event.dataTransfer?.files;
                        if (files && files.length > 0) {
                            let handled = false;
                            for (let i = 0; i < files.length; i++) {
                                if (files[i].type.startsWith("image/")) {
                                    event.preventDefault();
                                    let posRaw = view.posAtCoords({ x: event.clientX, y: event.clientY });
                                    const posToUse = posRaw !== null ? (typeof posRaw === "number" ? posRaw : (posRaw as any).pos) : null;
                                    const pos = posToUse ?? view.state.selection.main.head;
                                    handleImageFile(files[i], pos);
                                    handled = true;
                                }
                            }
                            if (handled) return true;
                        }
                        return false;
                    },
                    paste: (event, view) => {
                        const items = event.clipboardData?.items;
                        if (items) {
                            let handled = false;
                            for (let i = 0; i < items.length; i++) {
                                if (items[i].type.startsWith("image/")) {
                                    const file = items[i].getAsFile();
                                    if (file) {
                                        event.preventDefault();
                                        handleImageFile(file, view.state.selection.main.head);
                                        handled = true;
                                    }
                                }
                            }
                            if (handled) return true;
                        }
                        return false;
                    },
                }),
                EditorView.updateListener.of((update) => {
                    if (update.docChanged) {
                        doc = update.state.doc.toString();
                    }
                }),
            ],
        });
    }

    function attachEditor(node: HTMLDivElement) {
        let detachScroll: (() => void) | undefined;

        if (!editorRef) {
            editorRef = node;

            editor = new EditorView({
                // Tracking `doc` here would rebuild the editor on every keystroke.
                state: untrack(createEditorState),
                parent: editorRef,
            });

            const scroller = editor.scrollDOM;
            const onScroll = () => {
                if (previewScroller) syncScroll(scroller, previewScroller, "editor");
            };
            scroller.addEventListener("scroll", onScroll, { passive: true });
            const removeBar = overlayScrollbar(scroller);
            detachScroll = () => {
                removeBar?.();
                scroller.removeEventListener("scroll", onScroll);
            };
        }
        return () => {
            detachScroll?.();
            editor?.destroy();
            editorRef = undefined as any;
        };
    }

    let isSaving = $state(false);

    function wrap(mark: string) {
        const size = mark.length;
        editor.dispatch(
            editor.state.changeByRange((range) => {
                const { state } = editor;
                if (state.sliceDoc(range.from - size, range.from) === mark && state.sliceDoc(range.to, range.to + size) === mark) {
                    return {
                        changes: [
                            { from: range.from - size, to: range.from },
                            { from: range.to, to: range.to + size },
                        ],
                        range: EditorSelection.range(range.from - size, range.to - size),
                    };
                }
                return {
                    changes: [
                        { from: range.from, insert: mark },
                        { from: range.to, insert: mark },
                    ],
                    range: EditorSelection.range(range.from + size, range.to + size),
                };
            }),
        );
    }

    function prefixLines(prefix: string) {
        const { state } = editor;
        const { from, to } = state.selection.main;
        const lines = [];
        for (let n = state.doc.lineAt(from).number; n <= state.doc.lineAt(to).number; n++) lines.push(state.doc.line(n));
        const remove = lines.every((line) => line.text.startsWith(prefix));
        editor.dispatch({
            changes: lines.map((line) => (remove ? { from: line.from, to: line.from + prefix.length } : { from: line.from, insert: prefix })),
        });
    }

    function insertLink() {
        const { from, to } = editor.state.selection.main;
        const text = editor.state.sliceDoc(from, to) || "text";
        const url = from + text.length + 3;
        editor.dispatch({ changes: { from, to, insert: `[${text}](https://)` }, selection: { anchor: url, head: url + 8 } });
    }

    function insertSection() {
        const { state } = editor;
        const at = state.doc.lineAt(state.selection.main.to).to;
        const before = state.sliceDoc(0, at).trimEnd() ? "\n\n---\n\n## " : "## ";
        const name = "New section";
        editor.dispatch({
            changes: { from: at, insert: `${before}${name}\n\n` },
            selection: { anchor: at + before.length, head: at + before.length + name.length },
            scrollIntoView: true,
        });
    }

    const formats: { label: string; icon: Component; run: () => void }[] = [
        { label: "Bold", icon: SolarTextBold, run: () => wrap("**") },
        { label: "Italic", icon: SolarTextItalic, run: () => wrap("_") },
        { label: "Heading", icon: SolarHeading, run: () => prefixLines("### ") },
        { label: "Link", icon: SolarLink, run: insertLink },
        { label: "Quote", icon: SolarQuote, run: () => prefixLines("> ") },
        { label: "Bullet list", icon: SolarList, run: () => prefixLines("- ") },
        { label: "Numbered list", icon: SolarNumbered, run: () => prefixLines("1. ") },
    ];

    function format(run: () => void) {
        if (!editor || isSaving) return;
        run();
        editor.focus();
    }

    async function handleSave() {
        if (isSaving || uploading) return;
        isSaving = true;
        try {
            if (editor) {
                const docText = editor.state.doc.toString();
                const currentCursor = editor.state.selection.main.head;
                try {
                    const result = await prettier.formatWithCursor(docText, {
                        parser: "markdown",
                        plugins: [prettierPluginMarkdown],
                        tabWidth: 4,
                        cursorOffset: currentCursor,
                    });

                    if (result.formatted !== docText) {
                        editor.dispatch({
                            changes: { from: 0, to: docText.length, insert: result.formatted },
                            selection: { anchor: result.cursorOffset },
                            scrollIntoView: true,
                        });
                    }
                } catch (err) {
                    toast.error("Failed to format markdown on save. Saving unformatted content.");
                    console.error("Format on save failed:", err);
                }
            }

            const text = doc;
            if (await onSave(text)) savedDoc = text;
        } finally {
            isSaving = false;
        }
    }

    async function uploadImage(file: File): Promise<string> {
        const formData = new FormData();
        formData.append("file", file);

        try {
            const response = await fetch(`${PUBLIC_SERVER_URL}/upload`, {
                method: "POST",
                body: formData,
                credentials: "include",
            });

            const data = await response.json();
            if (!response.ok || !data?.success) {
                throw new Error(data?.error ?? "Upload failed");
            }
            return data.data.url;
        } catch (error) {
            console.error("Image upload failed:", error);
            throw error;
        }
    }

    const IMAGE_TYPES = ["image/png", "image/jpeg", "image/gif", "image/webp"];
    const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
    let uploads = 0;

    function handleImageFile(file: File, insertAt?: number) {
        if (!IMAGE_TYPES.includes(file.type)) {
            toast.error(`${file.name} can't be added`, { description: "Use a PNG, JPEG, GIF or WebP image." });
            return;
        }
        if (file.size > MAX_IMAGE_BYTES) {
            toast.error(`${file.name} is too large`, { description: "Images can be up to 5 MB." });
            return;
        }

        const pos = insertAt ?? editor.state.selection.main.head;
        const placeholder = `\n![Uploading ${file.name} (${++uploads})]()\n`;
        editor.dispatch({ changes: { from: pos, insert: placeholder }, selection: { anchor: pos + placeholder.length } });

        // Crossing the phone breakpoint builds a new `editor`.
        const replacePlaceholder = (insert: string) => {
            const from = editor.state.doc.toString().indexOf(placeholder);
            if (from !== -1) editor.dispatch({ changes: { from, to: from + placeholder.length, insert } });
        };

        uploading++;
        uploadImage(file)
            .then(
                (url) => replacePlaceholder(`\n![${file.name}](${url})\n`),
                () => {
                    replacePlaceholder("");
                    toast.error(`Failed to upload ${file.name}`);
                },
            )
            .finally(() => uploading--);
    }
</script>

{#snippet writePane()}
    <div {@attach attachEditor} class="size-full"></div>
{/snippet}

{#snippet previewPane()}
    <div class="typography rules max-w-none!">
        <PreRendered html={previewHtml} />
    </div>
{/snippet}

<div class="flex size-full flex-col gap-3 overflow-hidden p-3 lg:p-4">
    <header class="flex items-center justify-between gap-3 px-1">
        <div class="min-w-0">
            <h1 class="truncate text-2xl font-semibold tracking-tight">{title}</h1>
            <p class="text-sm {hasChanges ? TONE_TEXT.amber : 'text-taupe-400'}" aria-live="polite">
                {uploading ? "Uploading image" : hasChanges ? "Unsaved changes" : "All changes saved"}
            </p>
        </div>
        <Button variant="success" disabled={isSaving || !hasChanges || uploading > 0} onclick={handleSave}>
            {#if isSaving}<Spinner class="size-4.5" />{:else}<SolarDiskette class="size-4.5" />{/if}Save
        </Button>
    </header>

    {#if compact.current}
        <Tabs
            bind:value={pane}
            label="Write or preview"
            options={[
                { key: "write", label: "Write", icon: SolarPen2 },
                { key: "preview", label: "Preview", icon: SolarEye },
            ]}
        />
    {/if}

    {#if !compact.current || pane === "write"}
        <div
            role="toolbar"
            aria-label="Formatting"
            class="flex shrink-0 scrollbar-none items-center gap-1 overflow-x-auto overscroll-x-contain rounded-2xl bg-taupe-900 p-1"
        >
            {#each formats as { label, icon: FormatIcon, run } (label)}
                <Button size="icon" variant="ghost" tooltip={label} tooltipPlacement="bottom" onclick={() => format(run)}><FormatIcon /></Button>
            {/each}
            <FileUpload.Root
                class="contents"
                accept={IMAGE_TYPES}
                maxFileSize={MAX_IMAGE_BYTES}
                acceptedFiles={[]}
                onFileAccept={({ files }) => files.forEach((file) => handleImageFile(file))}
                onFileReject={({ files }) => files.forEach(({ file }) => handleImageFile(file))}
            >
                <FileUpload.Trigger>
                    {#snippet asChild(props)}
                        <Button
                            {...props() as Omit<ComponentProps<typeof Button>, "children">}
                            size="icon"
                            variant="ghost"
                            tooltip="Image"
                            tooltipPlacement="bottom"
                        >
                            <SolarGalleryAdd />
                        </Button>
                    {/snippet}
                </FileUpload.Trigger>
                <FileUpload.HiddenInput />
            </FileUpload.Root>
            <Button size="sm" variant="ghost" onclick={() => format(insertSection)}><SolarSection class="size-4.5" />Section</Button>
            <Select
                options={themeOptions}
                bind:value={currentTheme}
                aria-label="Editor theme"
                class="ml-auto w-40 shrink-0"
                triggerClass="h-9 rounded-xl"
            />
        </div>
    {/if}

    {#if compact.current}
        <div class={["relative min-h-0 flex-1 overflow-hidden rounded-3xl bg-taupe-900", pane !== "write" && "hidden"]}>{@render writePane()}</div>
        {#if pane === "preview"}
            <div {@attach overlayScrollbar} class="min-h-0 flex-1 overflow-y-auto rounded-3xl bg-taupe-900 p-4">{@render previewPane()}</div>
        {/if}
    {:else}
        <Splitter.Root
            panels={[
                { id: "editor", minSize: 25 },
                { id: "preview", minSize: 25 },
            ]}
            defaultSize={[50, 50]}
            class="flex min-h-0 flex-1"
        >
            <Splitter.Panel id="editor" class="relative overflow-hidden rounded-3xl bg-taupe-900">{@render writePane()}</Splitter.Panel>
            <Splitter.ResizeTrigger
                id="editor:preview"
                aria-label="Resize the editor"
                class="group flex w-3 cursor-col-resize items-center justify-center outline-none"
            >
                <div
                    class="h-10 w-1 rounded-full bg-taupe-700 transition-colors duration-200 group-hover:bg-taupe-400 group-focus-visible:bg-taupe-400"
                ></div>
            </Splitter.ResizeTrigger>
            <Splitter.Panel id="preview" class="relative overflow-hidden rounded-3xl bg-taupe-900">
                <div
                    {@attach attachPreviewScroll}
                    {@attach overlayScrollbar}
                    class="size-full overflow-y-auto p-5 [--bar-end:1rem] [--bar-start:1rem]"
                >
                    {@render previewPane()}
                </div>
            </Splitter.Panel>
        </Splitter.Root>
    {/if}
</div>

<ConfirmationDialog
    bind:open={showConfirmDialog}
    title="Leave without saving?"
    description="Your changes to this page will be lost."
    confirmText="Leave"
    tone="danger"
    onConfirm={proceedNavigation}
/>

<style>
    :global(.cm-content) {
        font-family: var(--font-mono);
    }

    :global(.cm-line) {
        padding: 0 1rem;
    }

    :global(.cm-editor) {
        outline: none !important;
        height: 100%;
        width: 100%;
    }

    :global(.cm-scroller) {
        height: 100% !important;
        overflow: auto;
        --bar-start: 1rem;
        --bar-end: 1rem;
    }

    :global(.cm-cursor) {
        border-left-width: 2px !important;
    }

    :global(.cm-trailingSpace) {
        background-color: transparent !important;
        background-image: radial-gradient(circle at center, var(--color-taupe-500) 1.5px, transparent 1.5px) !important;
        background-size: 1ch 100% !important;
        background-repeat: repeat-x !important;
    }
</style>
