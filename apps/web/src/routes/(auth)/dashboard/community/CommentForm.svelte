<script lang="ts">
    import { authClient } from "#lib/auth.js";
    import Field from "#lib/components/form/Field.svelte";
    import FormError from "#lib/components/form/FormError.svelte";
    import { spaForm } from "#lib/components/form/spaForm.js";
    import SubmitButton from "#lib/components/form/SubmitButton.svelte";
    import Avatar from "#lib/components/ui/Avatar.svelte";
    import Button from "#lib/components/ui/Button.svelte";
    import { FIELD } from "#lib/components/ui/input/field.js";
    import { TONE_TEXT } from "#lib/components/ui/tones.js";
    import type { Role } from "#lib/config/roles.js";
    import { cn } from "#lib/utils.js";
    import { overlayScrollbar } from "#lib/utils/overlayScrollbar.js";
    import { tick, untrack } from "svelte";
    import { z } from "zod";
    import SolarEye from "~icons/solar/eye-bold-duotone";
    import SolarPen from "~icons/solar/pen-bold-duotone";
    import Notes from "./Notes.svelte";

    let {
        draft = $bindable(""),
        editing = false,
        disabled = false,
        onSubmit,
        onCancel,
    }: {
        draft?: string;
        editing?: boolean;
        disabled?: boolean;
        onSubmit: (content: string) => Promise<string | undefined>;
        onCancel?: () => void;
    } = $props();

    const session = authClient.useSession();
    const MAX = 1000;
    const MAX_LINES = 40;
    const content = z
        .string()
        .trim()
        .min(1, "Write something first")
        .max(MAX, `Keep it under ${MAX} characters`)
        .refine((text) => text.split("\n").length <= MAX_LINES, `Keep it to ${MAX_LINES} lines`)
        .default("");
    const form = spaForm(z.object({ content }), {
        initial: { content: untrack(() => draft) },
        onSubmit: async (values) => {
            const failure = await onSubmit(values.content);
            if (failure) return failure;
            if (!editing) values.content = "";
            previewing = false;
        },
    });
    const { form: values, attach, submitting } = form;

    let previewing = $state(false);
    let field = $state<HTMLTextAreaElement>();
    async function togglePreview() {
        previewing = !previewing;
        if (previewing) return;
        await tick();
        field?.focus();
    }

    $effect(() => {
        draft = $values.content;
    });

    function onKey(event: KeyboardEvent & { currentTarget: HTMLTextAreaElement }) {
        if (event.key === "Enter" && (event.ctrlKey || event.metaKey) && !disabled) {
            event.preventDefault();
            event.currentTarget.form?.requestSubmit();
        } else if (event.key === "Escape" && onCancel) {
            event.stopPropagation();
            onCancel();
        }
    }
</script>

{#snippet fields()}
    <form {@attach attach} method="POST" class="group/form flex min-w-0 flex-1 flex-col gap-2">
        <Field {form} name="content" label={editing ? "Edit comment" : "Add a comment"} class="relative [&_label]:sr-only">
            {#snippet children(props)}
                {#if previewing}
                    <div
                        {@attach overlayScrollbar}
                        class="max-h-96 min-h-10 overflow-y-auto rounded-2xl bg-taupe-800/50 px-4 py-2.5"
                        aria-label="Preview"
                    >
                        <Notes text={$values.content} gifs />
                    </div>
                {/if}
                <textarea
                    {...props}
                    bind:this={field}
                    {@attach overlayScrollbar}
                    hidden={previewing}
                    bind:value={$values.content}
                    maxlength={MAX}
                    rows={1}
                    placeholder={editing ? "" : "Add a comment"}
                    onkeydown={onKey}
                    disabled={$submitting}
                    class={cn(FIELD, "field-sizing-content h-auto max-h-60 min-h-10 resize-none px-4 py-2.5")}></textarea>
            {/snippet}
        </Field>
        <FormError {form} />
        <div class={["items-center gap-2", editing || $values.content ? "flex" : "hidden group-focus-within/form:flex"]}>
            {const length = $derived($values.content.length)}
            <span
                class={[
                    "mr-auto min-w-0 text-xs tabular-nums",
                    length >= MAX ? TONE_TEXT.red : length > MAX * 0.8 ? TONE_TEXT.amber : "text-taupe-400",
                ]}
            >
                {length ? `${length}/${MAX}` : "Markdown and GIF links"}
            </span>
            <Button
                variant="ghost"
                size="sm"
                class="px-2.5"
                disabled={$submitting || !$values.content.trim()}
                aria-pressed={previewing}
                onclick={togglePreview}
            >
                {#if previewing}<SolarPen class="size-4" />Write{:else}<SolarEye class="size-4" />Preview{/if}
            </Button>
            {#if onCancel}<Button variant="ghost" size="sm" disabled={$submitting} onclick={onCancel}>Cancel</Button>{/if}
            <SubmitButton {form} {disabled} requireChanges={editing} class="h-8 rounded-xl px-3 text-xs">
                {editing ? "Save" : "Post"}
            </SubmitButton>
        </div>
    </form>
{/snippet}

{#if editing}
    {@render fields()}
{:else}
    <div class="flex gap-3">
        <Avatar src={$session.data?.user.image} role={($session.data?.user.role as Role | undefined) ?? "unverified"} size="sm" />
        {@render fields()}
    </div>
{/if}
