import { dock, type NoticeAction, type Tone } from "#lib/components/dock/dock.svelte.js";

type Id = string | number;
type Options = { id?: Id; description?: string; duration?: number; action?: NoticeAction };

const show = (tone: Tone, message: string, { id, ...options }: Options = {}): Id =>
    dock.show(tone, message, { ...options, id: id != null ? String(id) : undefined });

export const toast = Object.assign((message: string, options?: Options) => show("neutral", message, options), {
    success: (message: string, options?: Options) => show("success", message, options),
    info: (message: string, options?: Options) => show("info", message, options),
    warning: (message: string, options?: Options) => show("warning", message, options),
    error: (message: string, options?: Options) => show("error", message, options),
    loading: (message: string, options?: Options) => show("loading", message, options),
    dismiss: (id: Id) => dock.dismiss(String(id)),
});
