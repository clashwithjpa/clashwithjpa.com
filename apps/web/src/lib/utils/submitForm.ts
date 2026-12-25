import type { SuperForm } from "sveltekit-superforms";

/** Always `false`, because the form closes the dialog itself. */
// oxlint-disable-next-line typescript/no-explicit-any
export function submitForm({ submit, submitting }: Pick<SuperForm<any>, "submit" | "submitting">) {
    submit();
    return new Promise<false>((resolve) => {
        const unsubscribe = submitting.subscribe((busy) => {
            if (busy) return;
            // The first call comes before `subscribe` has returned.
            queueMicrotask(() => unsubscribe());
            resolve(false);
        });
    });
}
