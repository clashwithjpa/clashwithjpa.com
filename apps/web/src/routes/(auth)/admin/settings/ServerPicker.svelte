<script lang="ts">
    import Avatar from "#lib/components/ui/Avatar.svelte";
    import { FIELD_WITHIN } from "#lib/components/ui/input/field.js";
    import { OPTION, POPUP } from "#lib/components/ui/popup.js";
    import { tapAway } from "#lib/components/ui/tapAway.js";
    import { TONE_TEXT } from "#lib/components/ui/tones.js";
    import { cn } from "#lib/utils.js";
    import { overlayScrollbar } from "#lib/utils/overlayScrollbar.js";
    import { createListCollection } from "@ark-ui/svelte/collection";
    import { Portal } from "@ark-ui/svelte/portal";
    import { Select } from "@ark-ui/svelte/select";
    import { fade } from "svelte/transition";
    import SolarAltArrowDown from "~icons/solar/alt-arrow-down-linear";
    import SolarCheck from "~icons/solar/check-linear";
    import type { DiscordServer } from "./settings.js";

    let {
        value = $bindable(),
        servers,
        disabled = false,
        ...rest
    }: {
        value: string;
        servers: DiscordServer[];
        disabled?: boolean;
        id?: string;
        name?: string;
        "aria-invalid"?: "true" | undefined;
        "aria-describedby"?: string;
    } = $props();

    const collection = $derived(createListCollection({ items: servers, itemToString: (s) => s.name, itemToValue: (s) => s.id }));
    const selected = $derived(servers.find((s) => s.id === value));

    let shownBanner = $state<string | null>(null);

    const initials = (name: string) =>
        name
            .split(/\s+/)
            .map((word) => [...word][0] ?? "")
            .join("")
            .slice(0, 3);

    let open = $state(false);
    const away = tapAway(() => (open = false));
</script>

{#snippet counts(server: DiscordServer)}
    <span class="flex items-center gap-3 text-xs text-taupe-400 tabular-nums">
        {#if server.members !== null}
            <span class="truncate">{server.members.toLocaleString()} member{server.members === 1 ? "" : "s"}</span>
        {/if}
        {#if server.online !== null}
            <span class="flex shrink-0 items-center gap-1.5">
                <span class="size-2 rounded-full bg-emerald-500"></span>{server.online.toLocaleString()} online
            </span>
        {/if}
    </span>
{/snippet}

<Select.Root
    {collection}
    bind:open
    disabled={disabled || !servers.length}
    value={value ? [value] : []}
    onValueChange={(details) => {
        const next = details.value[0];
        if (next) value = next;
    }}
    ids={rest.id ? { trigger: rest.id } : undefined}
    lazyMount
    unmountOnExit
    positioning={{ placement: "bottom-start", gutter: 8, sameWidth: true }}
    class="w-full min-w-0"
>
    <Select.Control class={cn("rounded-3xl", FIELD_WITHIN)}>
        <Select.Trigger
            aria-invalid={rest["aria-invalid"]}
            aria-describedby={rest["aria-describedby"]}
            class="group relative isolate grid h-24 w-full cursor-pointer overflow-hidden rounded-3xl bg-taupe-900 text-left transition-colors duration-200 outline-none hover:bg-taupe-800 disabled:cursor-not-allowed"
        >
            {#key selected?.id ?? value}
                <span class="col-start-1 row-start-1 flex min-w-0 items-center gap-4 pr-14 pl-5" in:fade={{ duration: 200 }}>
                    {#if selected}
                        {#if selected.bannerUrl}
                            <img
                                src={selected.bannerUrl}
                                alt=""
                                draggable="false"
                                class={cn(
                                    "absolute inset-y-0 right-0 -z-1 h-full w-2/3 mask-l-from-20% object-cover opacity-0 transition-opacity duration-300",
                                    shownBanner === selected.bannerUrl && "opacity-40",
                                )}
                                onload={() => (shownBanner = selected.bannerUrl)}
                            />
                        {/if}
                        <Avatar src={selected.iconUrl} initials={initials(selected.name)} square class="size-14" />
                        <span class="flex min-w-0 flex-col gap-0.5">
                            <span class="text-xs font-medium text-taupe-400">Discord server</span>
                            <span class="truncate text-base/5 font-semibold text-taupe-50">{selected.name}</span>
                            {@render counts(selected)}
                        </span>
                    {:else if value}
                        <Avatar initials="?" square class="size-14" />
                        <span class="flex min-w-0 flex-col gap-0.5">
                            <span class="truncate text-sm font-semibold text-taupe-50">Unknown server</span>
                            <span class="truncate text-xs {TONE_TEXT.red}">The bot isn't in it. ID {value}</span>
                        </span>
                    {:else}
                        <Avatar initials="?" square class="size-14" />
                        <span class="truncate text-sm text-taupe-400">{servers.length ? "Pick a server" : "No server"}</span>
                    {/if}
                </span>
            {/key}
            <SolarAltArrowDown
                class="absolute top-1/2 right-5 size-4 -translate-y-1/2 text-taupe-300 transition-transform duration-250 ease-smooth group-data-[state=open]:rotate-180"
            />
        </Select.Trigger>
    </Select.Control>

    <Portal>
        <Select.Positioner>
            <Select.Content
                class={cn(
                    POPUP,
                    "z-9999 max-h-[min(20rem,calc(var(--available-height)-1rem))] w-(--reference-width) overflow-y-auto overscroll-contain p-1.5",
                )}
                {@attach away}
                {@attach overlayScrollbar}
            >
                {#each servers as server (server.id)}
                    <Select.Item item={server} class={cn(OPTION, "gap-3")}>
                        <Avatar src={server.iconUrl} initials={initials(server.name)} size="sm" square />
                        <span class="flex min-w-0 flex-1 flex-col">
                            <Select.ItemText class="truncate font-medium">{server.name}</Select.ItemText>
                            {@render counts(server)}
                        </span>
                        <Select.ItemIndicator class="shrink-0 text-emerald-400"><SolarCheck class="size-4" /></Select.ItemIndicator>
                    </Select.Item>
                {/each}
            </Select.Content>
        </Select.Positioner>
    </Portal>
</Select.Root>
