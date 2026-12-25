<script lang="ts">
    import Field from "#lib/components/form/Field.svelte";
    import FormError from "#lib/components/form/FormError.svelte";
    import { spaForm } from "#lib/components/form/spaForm.js";
    import SubmitButton from "#lib/components/form/SubmitButton.svelte";
    import Button from "#lib/components/ui/Button.svelte";
    import Input from "#lib/components/ui/Input.svelte";
    import { FIELD } from "#lib/components/ui/input/field.js";
    import Select from "#lib/components/ui/Select.svelte";
    import { TONE_TEXT } from "#lib/components/ui/tones.js";
    import TownHall from "#lib/components/ui/TownHall.svelte";
    import { toast } from "#lib/toast.js";
    import { cn, errorMessage } from "#lib/utils.js";
    import { overlayScrollbar } from "#lib/utils/overlayScrollbar.js";
    import { PUBLIC_SERVER_URL } from "$app/env/public";
    import { Collapsible } from "@ark-ui/svelte/collapsible";
    import { FileUpload } from "@ark-ui/svelte/file-upload";
    import { createCommunityPost, previewCommunityLink, updateCommunityPost, type PreviewCommunityLinkResponse } from "@repo/clashofclans-client";
    import { onDestroy, untrack } from "svelte";
    import { z } from "zod";
    import SolarGalleryAdd from "~icons/solar/gallery-add-bold-duotone";
    import SolarPlain from "~icons/solar/plain-bold-duotone";
    import ArmyPreview from "./ArmyPreview.svelte";
    import { halls, type Post } from "./community";
    import Notes from "./Notes.svelte";
    import RecentAttacks from "./RecentAttacks.svelte";

    let { initial, onSaved, onCancel }: { initial: Post | null; onSaved: (kind: Post["kind"]) => void; onCancel: () => void } = $props();

    const IMAGE_TYPES = ["image/png", "image/jpeg", "image/webp"];
    const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

    let screenshotIssue = $state("");
    let preview = $state<PreviewCommunityLinkResponse["data"]>();
    let linkIssue = $state("");
    let recentOpen = $state(false);
    let showNotes = $state(false);

    const form = spaForm(
        z.object({
            link: z.string().trim().min(1, "Paste an army or base link").max(2048).default(""),
            title: z.string().trim().min(1, "Give it a title").max(100).default(""),
            townHall: z.string().default(""),
            notesMarkdown: z.string().trim().max(4000).default(""),
            screenshot: z.string().default(""),
        }),
        {
            initial: untrack(() => ({
                link: initial?.link ?? "",
                title: initial?.title ?? "",
                townHall: initial?.townHall?.toString() ?? "",
                notesMarkdown: initial?.notesMarkdown ?? "",
            })),
            guard: true,
            onSubmit: async ({ link, title, townHall, notesMarkdown, screenshot }, { fieldErrors }) => {
                if (!preview) return linkIssue || "Wait for the link preview to load";
                const { kind } = preview;
                if (kind === "base" && !screenshot && !initial) {
                    fieldErrors([{ path: ["screenshot"], message: "Add a screenshot of the whole base" }]);
                    return;
                }
                const body = {
                    title,
                    link,
                    notesMarkdown,
                    townHall: kind === "army" && townHall ? Number(townHall) : null,
                    screenshot: kind === "base" && screenshot ? screenshot.split(",")[1] : undefined,
                };
                try {
                    const result = initial
                        ? await updateCommunityPost({ path: { id: initial.id }, body: { ...body, revision: initial.revision } })
                        : await createCommunityPost({ body });
                    if (!result.data) {
                        if (fieldErrors((result.error as { error?: unknown } | undefined)?.error)) return;
                        return errorMessage(result.error) ?? "Check the link, notes and image.";
                    }
                } catch (e) {
                    return errorMessage(e) ?? "Could not save post.";
                }
                toast.success(initial ? "Post updated" : kind === "army" ? "Army shared" : "Base shared", { description: title });
                onSaved(kind);
            },
        },
    );
    const { form: values, errors, attach, submitting } = form;
    const link = $derived($values.link.trim());

    $effect(() => {
        const value = link;
        const originalKind = initial?.kind;
        preview = undefined;
        linkIssue = "";
        if (!value) return;
        let active = true;
        const timer = setTimeout(async () => {
            try {
                const response = await previewCommunityLink({ body: { link: value } });
                if (!active) return;
                if (!response.data) throw new Error(errorMessage(response.error) ?? "Invalid Clash link.");
                const result = response.data.data;
                if (originalKind && originalKind !== result.kind) throw new Error("Use a link of the same type as the original post.");
                preview = result;
            } catch (e) {
                if (active) linkIssue = errorMessage(e) ?? "Could not load preview.";
            }
        }, 300);
        return () => {
            active = false;
            clearTimeout(timer);
        };
    });

    const reader = new FileReader();
    reader.onload = () => {
        $values.screenshot = String(reader.result);
        errors.update((current) => ({ ...current, screenshot: undefined }), { force: true });
    };
    reader.onerror = () => (screenshotIssue = "Could not read that image. Try another one.");
    onDestroy(() => reader.abort());

    function readScreenshot(file: File) {
        reader.abort();
        $values.screenshot = "";
        screenshotIssue = "";
        reader.readAsDataURL(file);
    }

    const currentImage = $derived(
        $values.screenshot ||
            (initial?.kind === "base" ? `${PUBLIC_SERVER_URL}/community/posts/${initial.id}/media/thumbnail?v=${initial.revision}` : ""),
    );
</script>

<form {@attach attach} method="POST" class="flex min-w-0 flex-col gap-5">
    <div class="flex flex-col gap-3">
        <Field {form} name="link" label="Link" help={link ? undefined : "Copy it from the share button in Clash of Clans."}>
            {#snippet children(props)}
                <Input
                    {...props}
                    type="url"
                    bind:value={$values.link}
                    maxlength={2048}
                    placeholder="https://link.clashofclans.com/…"
                    autocomplete="off"
                    disabled={$submitting}
                />
            {/snippet}
        </Field>
        {#if !initial}
            <Button size="sm" class="self-start" aria-expanded={recentOpen} disabled={$submitting} onclick={() => (recentOpen = !recentOpen)}>
                {recentOpen ? "Close recent attacks" : "Pick from recent attacks"}
            </Button>
        {/if}
        {#if !initial}
            <Collapsible.Root bind:open={recentOpen} lazyMount unmountOnExit>
                <Collapsible.Content class="collapse-panel">
                    <RecentAttacks
                        onChoose={(value) => {
                            $values.link = value;
                            errors.update((current) => ({ ...current, link: undefined }), { force: true });
                            recentOpen = false;
                        }}
                    />
                </Collapsible.Content>
            </Collapsible.Root>
        {/if}
        {#if linkIssue}
            <p role="alert" class="text-xs {TONE_TEXT.red}">{linkIssue}</p>
        {:else if preview}
            {#if preview.duplicate && !initial}<p class="text-xs {TONE_TEXT.amber}">You've already shared this link.</p>{/if}
            {#if preview.army}
                <ArmyPreview army={preview.army} />
            {:else if preview.kind === "base"}
                <div class="flex items-center gap-3 text-sm text-taupe-100">
                    <TownHall level={preview.townHall} class="size-10" />
                    Town Hall {preview.townHall} · {preview.layoutType === "WB" ? "War Base" : "Home Village"}
                </div>
            {/if}
        {:else if link}
            <div class="flex items-center gap-3" role="status" aria-label="Loading the preview">
                {#each { length: 5 }, i (i)}<div class="size-10 skeleton rounded-xl"></div>{/each}
            </div>
        {/if}
    </div>

    {#if preview?.kind === "base"}
        <FileUpload.Root
            class="flex flex-col gap-1.5"
            accept={IMAGE_TYPES}
            maxFiles={1}
            maxFileSize={MAX_IMAGE_BYTES}
            acceptedFiles={[]}
            disabled={$submitting}
            onFileAccept={({ files }) => files[0] && readScreenshot(files[0])}
            onFileReject={({ files }) => {
                if (!files.length) return;
                screenshotIssue = files[0].errors.includes("FILE_TOO_LARGE") ? "Choose an image under 5 MB" : "Choose one PNG, JPEG or WebP image";
            }}
        >
            <FileUpload.Label class="w-fit text-sm font-medium text-taupe-200">Screenshot of the full layout</FileUpload.Label>
            <FileUpload.Dropzone
                class="tap group relative flex min-h-32 cursor-pointer flex-col items-center justify-center gap-2 overflow-clip rounded-2xl bg-taupe-800 text-sm text-taupe-300 outline-none hover:bg-taupe-700 focus-visible:ring-2 focus-visible:ring-taupe-400/70 data-dragging:bg-taupe-700 data-dragging:ring-2 data-dragging:ring-taupe-400/70"
            >
                {#if currentImage}
                    <img class="max-h-60 w-full object-contain" alt="The base layout" src={currentImage} />
                    <span class="absolute right-2 bottom-2 rounded-xl bg-taupe-950/80 px-3 py-1.5 text-xs text-taupe-100">Replace</span>
                {:else}
                    <SolarGalleryAdd class="size-8 text-taupe-400" />
                    <span>Drop an image here or pick one</span>
                {/if}
            </FileUpload.Dropzone>
            <FileUpload.HiddenInput />
            {#if screenshotIssue || $errors.screenshot}
                <p role="alert" class="text-xs {TONE_TEXT.red}">{screenshotIssue || $errors.screenshot}</p>
            {:else}
                <p class="text-xs text-taupe-400">PNG, JPEG or WebP, up to 5 MB.{initial ? " Leave it to keep the current image." : ""}</p>
            {/if}
        </FileUpload.Root>
    {/if}

    <Field {form} name="title" label="Title">
        {#snippet children(props)}
            <Input
                {...props}
                bind:value={$values.title}
                maxlength={100}
                placeholder={preview?.kind === "base" ? "Anti-3 star war base" : "Dragon blimp attack"}
                autocomplete="off"
                disabled={$submitting}
            />
        {/snippet}
    </Field>

    {#if preview?.kind === "army"}
        <Field {form} name="townHall" label="Recommended Town Hall">
            {#snippet children(props)}
                <Select
                    {...props}
                    options={[{ value: "", label: "Any Town Hall" }, ...halls]}
                    bind:value={$values.townHall}
                    placeholder="Any Town Hall"
                    disabled={$submitting}
                />
            {/snippet}
        </Field>
    {/if}

    <Field {form} name="notesMarkdown" label="Notes" class="relative">
        {#snippet children(props)}
            {#if showNotes}
                <div class="min-h-32 rounded-2xl bg-taupe-800 px-4 py-2.5"><Notes text={$values.notesMarkdown || "Nothing written yet."} /></div>
            {:else}
                <textarea
                    {...props}
                    {@attach overlayScrollbar}
                    bind:value={$values.notesMarkdown}
                    maxlength={4000}
                    disabled={$submitting}
                    placeholder="How should members use it?"
                    class={cn(FIELD, "h-auto min-h-32 resize-y px-4 py-2.5")}></textarea>
            {/if}
            <div class="flex items-center justify-between gap-2">
                <p class="text-xs text-taupe-400">**bold**, *italics* and lists work.</p>
                <Button size="sm" variant="ghost" aria-pressed={showNotes} onclick={() => (showNotes = !showNotes)}>
                    {showNotes ? "Write" : "Preview"}
                </Button>
            </div>
        {/snippet}
    </Field>

    <FormError {form} />
    <div class="flex gap-2">
        <SubmitButton {form} icon={SolarPlain} class="flex-1">{initial ? "Save changes" : "Publish"}</SubmitButton>
        <Button variant="ghost" disabled={$submitting} onclick={onCancel}>Cancel</Button>
    </div>
</form>
