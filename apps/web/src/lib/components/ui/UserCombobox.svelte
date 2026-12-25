<script lang="ts" module>
    import type { Role } from "#lib/config/roles.js";

    export type ComboboxUser = {
        id: string;
        name: string;
        discordId?: string | null;
        username?: string | null;
        image?: string | null;
        role?: Role | null;
    };
</script>

<script lang="ts">
    import Avatar from "#lib/components/ui/Avatar.svelte";
    import Spinner from "#lib/components/ui/Spinner.svelte";
    import { cn } from "#lib/utils.js";
    import { overlayScrollbar } from "#lib/utils/overlayScrollbar.js";
    import { createListCollection } from "@ark-ui/svelte/collection";
    import { Combobox } from "@ark-ui/svelte/combobox";
    import { Portal } from "@ark-ui/svelte/portal";
    import SolarClose from "~icons/solar/close-linear";
    import SolarMagnifer from "~icons/solar/magnifer-linear";
    import { FIELD_BUTTON, FIELD_WITHIN } from "./input/field";
    import { OPTION, POPUP, usePopupLayer } from "./popup";
    import { tapAway } from "./tapAway";

    let {
        value = $bindable<ComboboxUser | null>(null),
        search,
        placeholder = "Search users…",
        class: className = "",
        disabled = false,
        open = $bindable(false),
        ...rest
    }: {
        value?: ComboboxUser | null;
        search: (query: string) => Promise<ComboboxUser[]>;
        placeholder?: string;
        class?: string;
        disabled?: boolean;
        open?: boolean;
        id?: string;
        name?: string;
        "aria-invalid"?: "true" | undefined;
        "aria-describedby"?: string;
    } = $props();

    const popup = usePopupLayer();
    const away = tapAway(() => (open = false));
    let query = $state("");
    let text = $derived(value?.name ?? "");
    let results = $state.raw<ComboboxUser[]>([]);
    let status = $state<"idle" | "searching" | "failed">("idle");

    const items = $derived(query ? results : value ? [value] : []);
    const collection = $derived(createListCollection({ items, itemToString: (u) => u.name, itemToValue: (u) => u.id }));

    $effect(() => {
        const q = query.trim();
        if (!q) {
            results = [];
            status = "idle";
            return;
        }
        status = "searching";
        let stale = false;
        const timer = setTimeout(async () => {
            try {
                const found = await search(q);
                if (stale) return;
                results = found;
                status = "idle";
            } catch {
                if (!stale) status = "failed";
            }
        }, 250);
        return () => {
            stale = true;
            clearTimeout(timer);
        };
    });

    $effect(() => {
        if (open) return;
        query = "";
        text = value?.name ?? "";
    });
</script>

<Combobox.Root
    {collection}
    {disabled}
    bind:open
    value={value ? [value.id] : []}
    inputValue={text}
    onInputValueChange={(details) => {
        text = details.inputValue;
        if (details.reason === "input-change") query = details.inputValue;
    }}
    onValueChange={(details) => (value = details.items[0] ?? null)}
    ids={rest.id ? { input: rest.id } : undefined}
    inputBehavior="autohighlight"
    openOnClick
    lazyMount
    unmountOnExit
    loading={status === "searching"}
    positioning={{ placement: "bottom-start", gutter: 8, sameWidth: false, ...popup.positioning }}
    class={cn("w-full min-w-0", className)}
>
    <Combobox.Control
        class={cn(
            "flex h-10 w-full items-center gap-2 rounded-2xl bg-taupe-800 pr-1 pl-3 text-sm text-taupe-50 transition-[background-color,box-shadow] duration-200 hover:bg-taupe-700/70",
            FIELD_WITHIN,
        )}
    >
        {#if status === "searching"}
            <Spinner class="size-4.5 text-taupe-400" />
        {:else if value && !query}
            <Avatar src={value.image ?? null} discordId={value.discordId} role={value.role ?? null} size="xs" class="size-6.5" />
        {:else}
            <SolarMagnifer class="size-4.5 shrink-0 text-taupe-500" />
        {/if}
        <Combobox.Input
            {placeholder}
            name={rest.name}
            aria-invalid={rest["aria-invalid"]}
            aria-describedby={rest["aria-describedby"]}
            autocomplete="off"
            onfocus={(event) => (event.currentTarget as HTMLInputElement).select()}
            class="h-full w-full min-w-0 truncate border-0 bg-transparent p-0 text-sm text-taupe-50 shadow-none outline-none placeholder:text-taupe-500 focus:ring-0 disabled:cursor-not-allowed"
        />
        <Combobox.ClearTrigger class={FIELD_BUTTON} aria-label="Clear"><SolarClose class="size-4" /></Combobox.ClearTrigger>
    </Combobox.Control>

    <Portal container={popup.container}>
        <Combobox.Positioner>
            <Combobox.Content
                class={cn(
                    POPUP,
                    "max-h-[min(20rem,calc(var(--available-height)-1rem))] w-max max-w-(--available-width) min-w-(--reference-width) overflow-y-auto overscroll-contain p-1.5",
                    popup.layer,
                )}
                {@attach away}
                {@attach overlayScrollbar}
            >
                {#each items as user (user.id)}
                    <Combobox.Item item={user} class={cn(OPTION, "gap-3")}>
                        <Avatar src={user.image ?? null} discordId={user.discordId} role={user.role ?? null} size="xs" />
                        <span class="flex min-w-0 flex-col">
                            <Combobox.ItemText class="truncate font-medium">{user.name}</Combobox.ItemText>
                            {#if user.username || user.discordId}
                                <span class={cn("truncate text-xs text-taupe-400", !user.username && "font-mono")}>
                                    {user.username ? `@${user.username}` : user.discordId}
                                </span>
                            {/if}
                        </span>
                    </Combobox.Item>
                {/each}
                {#if items.length === 0}
                    <p class="px-3 py-2 text-sm text-taupe-400">
                        {#if status === "searching"}Searching…{:else if status === "failed"}Search failed, try again{:else if query}No users found{:else}Type
                            a name or ID{/if}
                    </p>
                {/if}
            </Combobox.Content>
        </Combobox.Positioner>
    </Portal>
</Combobox.Root>
