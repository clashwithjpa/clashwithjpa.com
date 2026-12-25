import { onDestroy } from "svelte";
import { fromAction } from "svelte/attachments";
import { defaults, setError, superForm, type FormOptions, type SuperValidated } from "sveltekit-superforms";
import { zod4, zod4Client } from "sveltekit-superforms/adapters";
import type { z } from "zod";

type Shape = z.ZodObject<z.ZodRawShape>;
type Data<S extends Shape> = z.infer<S> & Record<string, unknown>;

type Options<S extends Shape> = {
    initial?: Partial<z.input<S>>;
    /** Throw or return a string to show an error under the form. */
    onSubmit: (data: z.infer<S>, context: { fieldErrors: (issues: unknown) => boolean }) => unknown;
    guard?: boolean;
    resetForm?: boolean;
};

type Issue = { path?: unknown; message?: unknown };

let nextId = 0;

export function spaForm<S extends Shape>(schema: S, { initial, onSubmit, guard = false, resetForm = false }: Options<S>) {
    const options: FormOptions<Data<S>> = {
        id: `form-${++nextId}`,
        SPA: true,
        dataType: "json",
        validators: zod4Client(schema as never) as never,
        validationMethod: "onblur",
        resetForm,
        invalidateAll: false,
        applyAction: false,
        taintedMessage: guard ? "You have unsaved changes. Leave without saving?" : null,
        onUpdate: async (event) => {
            const { form } = event;
            if (!form.valid) return;
            const fieldErrors = (issues: unknown) => {
                if (!Array.isArray(issues)) return false;
                let placed = false;
                for (const { path, message } of issues as Issue[]) {
                    const field = Array.isArray(path) ? path.join(".") : undefined;
                    if (!field || typeof message !== "string" || !(String((path as unknown[])[0]) in form.data)) continue;
                    setError(form, field as never, message);
                    placed = true;
                }
                return placed;
            };
            const failure = await onSubmit(form.data as z.infer<S>, { fieldErrors });
            if (typeof failure === "string") setError(form, "", failure);
            // A success would mark the edits as saved and disarm the leave guard.
            if (!form.valid) event.result = { type: "failure", status: 400, data: { form } } as unknown as typeof event.result;
        },
        onError: ({ result }) => console.error(result.error),
    };
    const form = superForm(defaults(initial as never, zod4(schema as never)) as unknown as SuperValidated<Data<S>>, options);
    // Otherwise the leave guard stays armed on the next page.
    onDestroy(() => form.tainted.set(undefined));
    return { ...form, attach: fromAction(form.enhance) };
}
