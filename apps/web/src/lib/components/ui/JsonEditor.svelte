<script lang="ts">
    import { FIELD_WITHIN } from "#lib/components/ui/input/field.js";
    import { cn } from "#lib/utils.js";
    import { overlayScrollbar } from "#lib/utils/overlayScrollbar.js";
    import { bracketMatching } from "@codemirror/language";
    import { Compartment, EditorState } from "@codemirror/state";
    import {
        Decoration,
        EditorView,
        lineNumbers,
        MatchDecorator,
        placeholder as placeholderText,
        ViewPlugin,
        type DecorationSet,
    } from "@codemirror/view";
    import { minimalSetup } from "codemirror";
    import { untrack } from "svelte";
    import type { Attachment } from "svelte/attachments";

    let {
        value = $bindable(""),
        label,
        placeholder = "",
        disabled = false,
        class: className = "",
        ...aria
    }: {
        value?: string;
        label: string;
        placeholder?: string;
        disabled?: boolean;
        class?: string;
        id?: string;
        "aria-invalid"?: "true";
        "aria-describedby"?: string;
        "aria-required"?: "true";
    } = $props();

    let view: EditorView | undefined;
    const outside = new Compartment();

    const words = new MatchDecorator({
        regexp: /("(?:[^"\\]|\\.)*")(\s*:)?|(-?\d[\d.eE+-]*)|\b(?:true|false|null)\b/g,
        decorate: (add, from, _to, match) => {
            const [all, text, colon, number] = match;
            const color = colon ? "text-sky-300" : text ? "text-emerald-300" : number ? "text-amber-300" : "text-purple-300";
            add(from, from + (text ?? all).length, Decoration.mark({ class: color }));
        },
    });
    const colors = ViewPlugin.define<{ marks: DecorationSet; update: (update: Parameters<typeof words.updateDeco>[0]) => void }>(
        (editor) => ({
            marks: words.createDeco(editor),
            update(update) {
                this.marks = words.updateDeco(update, this.marks);
            },
        }),
        { decorations: (plugin) => plugin.marks },
    );

    const theme = EditorView.theme(
        {
            "&": { maxHeight: "18rem", fontSize: "0.75rem", backgroundColor: "transparent" },
            "&.cm-focused": { outline: "none" },
            ".cm-scroller": { minHeight: "9rem", fontFamily: "var(--font-mono)", lineHeight: "1.6" },
            ".cm-content": { padding: "0.75rem 0", caretColor: "var(--color-taupe-50)" },
            ".cm-line": { padding: "0 1rem 0 0.5rem" },
            ".cm-gutters": { backgroundColor: "var(--color-taupe-800)", color: "var(--color-taupe-500)", border: "none", paddingLeft: "0.5rem" },
            ".cm-cursor": { borderLeftColor: "var(--color-taupe-50)" },
            ".cm-placeholder": { color: "var(--color-taupe-500)" },
            "&.cm-focused .cm-matchingBracket": { backgroundColor: "var(--color-taupe-600)" },
        },
        { dark: true },
    );

    const outsideOptions = () => [
        EditorState.readOnly.of(disabled),
        EditorView.editable.of(!disabled),
        EditorView.contentAttributes.of({ ...(aria as Record<string, string>), "aria-label": label }),
    ];

    function pretty(text: string) {
        try {
            return JSON.stringify(JSON.parse(text), null, 2);
        } catch {
            return null;
        }
    }

    const attachEditor: Attachment<HTMLElement> = (node) => {
        const editor = new EditorView({
            parent: node,
            state: untrack(() =>
                EditorState.create({
                    doc: value,
                    extensions: [
                        minimalSetup,
                        lineNumbers(),
                        bracketMatching(),
                        colors,
                        theme,
                        placeholderText(placeholder),
                        outside.of(outsideOptions()),
                        EditorView.updateListener.of((update) => {
                            if (update.docChanged) value = update.state.doc.toString();
                        }),
                        EditorView.domEventHandlers({
                            paste(event, editor) {
                                const { main } = editor.state.selection;
                                if (editor.state.readOnly || main.to - main.from < editor.state.doc.length) return false;
                                const insert = pretty(event.clipboardData?.getData("text/plain") ?? "");
                                if (!insert) return false;
                                event.preventDefault();
                                editor.dispatch({ changes: { from: 0, to: main.to, insert }, selection: { anchor: 0 }, userEvent: "input.paste" });
                                return true;
                            },
                        }),
                    ],
                }),
            ),
        });
        view = editor;
        const removeBar = overlayScrollbar(editor.scrollDOM);
        return () => {
            removeBar?.();
            editor.destroy();
            view = undefined;
        };
    };

    $effect(() => {
        const next = value;
        if (view && next !== view.state.doc.toString()) view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: next } });
    });
    $effect(() => {
        const options = outsideOptions();
        view?.dispatch({ effects: outside.reconfigure(options) });
    });
</script>

<div
    {@attach attachEditor}
    class={cn("relative min-w-0 overflow-hidden rounded-2xl bg-taupe-800 text-taupe-300", FIELD_WITHIN, disabled && "opacity-50", className)}
></div>
