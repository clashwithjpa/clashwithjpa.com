<script lang="ts">
    import Button from "#lib/components/ui/Button.svelte";
    import Input from "#lib/components/ui/Input.svelte";
    import ScrollArea from "#lib/components/ui/ScrollArea.svelte";
    import Select, { type Option } from "#lib/components/ui/Select.svelte";
    import Spinner from "#lib/components/ui/Spinner.svelte";
    import UserCombobox, { type ComboboxUser } from "#lib/components/ui/UserCombobox.svelte";
    import { channelOptions, roleOptions, type GuildChannel, type GuildRole } from "#lib/discord/options.js";
    import { errorMessage } from "#lib/utils.js";
    import { getAdminClanDiscordOptions, searchAdminClanDiscordMembers } from "@repo/clashofclans-client";
    import type { Component } from "svelte";
    import SimpleIconsDiscord from "~icons/simple-icons/discord";
    import TablerDeviceFloppy from "~icons/tabler/device-floppy";
    import TablerFlag from "~icons/tabler/flag";
    import TablerPlus from "~icons/tabler/plus";
    import TablerTargetArrow from "~icons/tabler/target-arrow";

    export interface ClanForm {
        cocClanCode: string;
        cocClanName: string;
        cocClanLevel: string | number | null;
        cocClanTag: string;
        discordClanRoleId: string;
        discordClanChannelId: string;
        discordMemberRoleId: string;
        discordElderRoleId: string;
        discordColeaderRoleId: string;
        discordLeaderRoleId: string;
        discordLeaderId: string;
        attacksRequirement: number;
        donationsRequirement: number;
        clangamesRequirement: number;
    }

    interface Props {
        editingId: number | null;
        form: ClanForm;
        hasChanges?: boolean;
        saving?: boolean;
        onSubmit: () => void;
        onCancel: () => void;
    }

    let { editingId, form = $bindable(), hasChanges = false, saving = false, onSubmit, onCancel }: Props = $props();

    type RoleField = "discordClanRoleId" | "discordMemberRoleId" | "discordElderRoleId" | "discordColeaderRoleId" | "discordLeaderRoleId";

    let roles = $state.raw<GuildRole[]>([]);
    let channels = $state.raw<GuildChannel[]>([]);
    let discordStatus = $state<"loading" | "ready" | "error">("loading");
    let discordError = $state("");

    async function loadDiscordOptions() {
        discordStatus = "loading";
        try {
            const resp = await getAdminClanDiscordOptions({});
            if (resp.data) {
                ({ roles, channels } = resp.data.data);
                discordStatus = "ready";
                return;
            }
            discordError = errorMessage(resp.error) ?? "Couldn't load roles and channels";
        } catch (e) {
            discordError = errorMessage(e) ?? "Couldn't load roles and channels";
        }
        discordStatus = "error";
    }
    loadDiscordOptions();

    // A saved ID that Discord no longer lists still needs an option, or the field would look empty while holding a value.
    function withSaved(options: Option[], id: string, kind: string): Option[] {
        if (!id || options.some((option) => option.value === id)) return options;
        return [{ value: id, label: `Unknown ${kind}`, hint: id }, ...options];
    }

    const placeholder = (text: string) => (discordStatus === "error" ? "Couldn't load" : text);
    const rolesFor = (id: string) => withSaved(roleOptions(roles.filter((role) => !role.managed || role.id === id)), id, "role");

    let members = $state<Record<string, ComboboxUser>>({});

    async function searchMembers(search: string): Promise<ComboboxUser[]> {
        const { data } = await searchAdminClanDiscordMembers({ query: { search }, throwOnError: true });
        return data.data.members.map(({ id, name, username, avatarUrl, role }) => ({ id, discordId: id, name, username, image: avatarUrl, role }));
    }

    $effect(() => {
        const id = form.discordLeaderId;
        if (!id || members[id]) return;
        searchMembers(id)
            .then(([member]) => (members[id] = member ?? { id, discordId: id, name: "Not in the server" }))
            .catch(() => (members[id] = { id, discordId: id, name: `User ${id}` }));
    });

    const leader = $derived(members[form.discordLeaderId] ?? null);

    function setLeader(member: ComboboxUser | null) {
        if (member) members[member.id] = member;
        form.discordLeaderId = member?.id ?? "";
    }

    let isEditing = $derived(editingId !== null);

    let discordFilled = $derived(
        [
            form.discordClanRoleId,
            form.discordClanChannelId,
            form.discordMemberRoleId,
            form.discordElderRoleId,
            form.discordColeaderRoleId,
            form.discordLeaderRoleId,
            form.discordLeaderId,
        ].every((v) => v.trim() !== ""),
    );
</script>

{#snippet sectionHeader(icon: Component, title: string)}
    {const SectionIcon = $derived(icon)}
    <div class="flex items-center gap-2 text-stone-400">
        <SectionIcon class="size-5 shrink-0" />
        <h4 class="text-xs font-semibold tracking-wide uppercase">{title}</h4>
    </div>
{/snippet}

{#snippet fieldSkeleton()}
    <div class="h-10 w-full skeleton rounded-lg"></div>
{/snippet}

{#snippet roleField(label: string, field: RoleField)}
    <div class="flex min-w-0 flex-col items-start gap-1">
        <p class="text-sm font-medium">{label}</p>
        {#if discordStatus === "loading"}
            {@render fieldSkeleton()}
        {:else}
            <Select
                options={discordStatus === "ready" ? rolesFor(form[field]) : []}
                bind:value={form[field]}
                placeholder={placeholder("Pick a role")}
                disabled={saving || discordStatus !== "ready"}
            />
        {/if}
    </div>
{/snippet}

<div class="flex size-full flex-col">
    <div class="flex items-center gap-4">
        <div class="flex-1 overflow-hidden">
            <h3 class="truncate text-xl font-medium text-stone-50">{isEditing ? "Edit Clan" : "Add Clan"}</h3>
            <p class="truncate text-xs text-stone-400">
                {isEditing
                    ? "Update this clan's details, Discord links and requirements."
                    : "Register a JPA clan with its Discord links and requirements."}
            </p>
        </div>
    </div>

    <ScrollArea wrapperClass="-ml-1 -mr-4 flex min-h-0 flex-1 flex-col" class="min-h-0 flex-1 overflow-x-hidden py-4 pr-4 pl-1">
        <div class="flex flex-col gap-6">
            <section class="flex flex-col gap-3">
                {@render sectionHeader(TablerFlag, "Clan details")}
                <div class="grid grid-cols-2 gap-3">
                    <div class="flex flex-col items-start gap-1">
                        <p class="text-sm font-medium">Clan code</p>
                        <Input placeholder="e.g. main" bind:value={form.cocClanCode} disabled={saving} />
                    </div>
                    <div class="flex flex-col items-start gap-1">
                        <p class="text-sm font-medium">Clan level</p>
                        <Input type="number" min={0} placeholder="e.g. 20" bind:value={form.cocClanLevel} disabled={saving} />
                    </div>
                    <div class="col-span-2 flex flex-col items-start gap-1">
                        <p class="text-sm font-medium">Clan tag</p>
                        <Input placeholder="#ABC123" bind:value={form.cocClanTag} disabled={saving} />
                    </div>
                    <div class="col-span-2 flex flex-col items-start gap-1">
                        <p class="text-sm font-medium">Clan name</p>
                        <Input placeholder="Clan name" bind:value={form.cocClanName} disabled={saving} />
                    </div>
                </div>
            </section>

            <section class="flex flex-col gap-3">
                {@render sectionHeader(SimpleIconsDiscord, "Discord")}
                {#if discordStatus === "error"}
                    <div class="flex items-center justify-between gap-3">
                        <p class="text-xs text-red-400">{discordError}</p>
                        <Button size="sm" variant="ghost" class="shrink-0" onclick={loadDiscordOptions}>Retry</Button>
                    </div>
                {/if}
                <div class="grid grid-cols-2 gap-3">
                    {@render roleField("Clan role", "discordClanRoleId")}
                    <div class="flex min-w-0 flex-col items-start gap-1">
                        <p class="text-sm font-medium">Clan channel</p>
                        {#if discordStatus === "loading"}
                            {@render fieldSkeleton()}
                        {:else}
                            <Select
                                options={discordStatus === "ready" ? withSaved(channelOptions(channels), form.discordClanChannelId, "channel") : []}
                                bind:value={form.discordClanChannelId}
                                placeholder={placeholder("Pick a channel")}
                                disabled={saving || discordStatus !== "ready"}
                            />
                        {/if}
                    </div>
                    {@render roleField("Member role", "discordMemberRoleId")}
                    {@render roleField("Elder role", "discordElderRoleId")}
                    {@render roleField("Co-leader role", "discordColeaderRoleId")}
                    {@render roleField("Leader role", "discordLeaderRoleId")}
                    <div class="col-span-2 flex min-w-0 flex-col items-start gap-1">
                        <p class="text-sm font-medium">Leader</p>
                        {#if form.discordLeaderId && !leader}
                            {@render fieldSkeleton()}
                        {:else}
                            <UserCombobox
                                bind:value={() => leader, setLeader}
                                search={searchMembers}
                                placeholder="Search by name, username or ID…"
                                disabled={saving}
                            />
                        {/if}
                    </div>
                </div>
            </section>

            <section class="flex flex-col gap-3">
                {@render sectionHeader(TablerTargetArrow, "Requirements")}
                <div class="grid grid-cols-2 gap-3">
                    <div class="flex flex-col items-start gap-1">
                        <p class="text-sm font-medium">Attacks</p>
                        <Input type="number" min={0} placeholder="0" bind:value={form.attacksRequirement} disabled={saving} />
                    </div>
                    <div class="flex flex-col items-start gap-1">
                        <p class="text-sm font-medium">Donations</p>
                        <Input type="number" min={0} placeholder="0" bind:value={form.donationsRequirement} disabled={saving} />
                    </div>
                    <div class="col-span-2 flex flex-col items-start gap-1">
                        <p class="text-sm font-medium">Clan games</p>
                        <Input type="number" min={0} placeholder="0" bind:value={form.clangamesRequirement} disabled={saving} />
                    </div>
                </div>
            </section>
        </div>
    </ScrollArea>

    <div class="space-y-2 border-t border-stone-700/50 pt-4">
        <Button class="w-full gap-2" variant={hasChanges ? "waiting" : "success"} disabled={saving || !discordFilled} onclick={onSubmit}>
            {#if saving}
                <Spinner class="size-5" />
                Saving...
            {:else if isEditing}
                <TablerDeviceFloppy class="size-5" />
                Save Changes
            {:else}
                <TablerPlus class="size-5" />
                Add Clan
            {/if}
        </Button>
        <Button class="w-full" variant="ghost" disabled={saving} onclick={onCancel}>Cancel</Button>
    </div>
</div>
