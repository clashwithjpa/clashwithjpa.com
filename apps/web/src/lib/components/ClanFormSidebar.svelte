<script lang="ts" module>
    import type { CreateAdminClanData, GetAdminClansResponse } from "@repo/clashofclans-client";
    import { z } from "zod";

    export type Clan = GetAdminClansResponse["data"]["clans"][number];
    export type ClanPayload = CreateAdminClanData["body"];

    const picked = (what: string) => z.string().trim().min(1, `Pick ${what}`).default("");
    const requirement = z
        .number()
        .int("Use a whole number")
        .min(0, "Can't be negative")
        .nullable()
        .transform((value) => value ?? 0)
        .default(0);

    const schema = z.object({
        cocClanCode: z.string().trim().min(1, "Enter a clan code").default(""),
        cocClanLevel: z.number().int("Use a whole number").nullable().default(null),
        cocClanTag: z
            .string()
            .trim()
            .toUpperCase()
            .transform((tag) => (tag && !tag.startsWith("#") ? `#${tag}` : tag))
            .pipe(z.string().min(2, "Enter a clan tag"))
            .default(""),
        cocClanName: z.string().trim().default(""),
        discordClanRoleId: picked("a clan role"),
        discordClanChannelId: picked("a clan channel"),
        discordStrikeChannelId: z.string().default(""),
        discordMemberRoleId: picked("a member role"),
        discordElderRoleId: picked("an elder role"),
        discordColeaderRoleId: picked("a co-leader role"),
        discordLeaderRoleId: picked("a leader role"),
        discordLeaderId: picked("a leader"),
        attacksRequirement: requirement,
        donationsRequirement: requirement,
        clangamesRequirement: requirement,
    });
</script>

<script lang="ts">
    import Field from "#lib/components/form/Field.svelte";
    import FormError from "#lib/components/form/FormError.svelte";
    import { spaForm } from "#lib/components/form/spaForm.js";
    import SubmitButton from "#lib/components/form/SubmitButton.svelte";
    import Button from "#lib/components/ui/Button.svelte";
    import Input from "#lib/components/ui/Input.svelte";
    import Select, { type Option } from "#lib/components/ui/Select.svelte";
    import { TONE } from "#lib/components/ui/tones.js";
    import UserCombobox, { type ComboboxUser } from "#lib/components/ui/UserCombobox.svelte";
    import { channelOptions, roleOptions, type GuildChannel, type GuildRole } from "#lib/discord/options.js";
    import { cn } from "#lib/utils.js";
    import { errorMessage } from "#lib/utils.js";
    import { getAdminClanDiscordOptions, searchAdminClanDiscordMembers } from "@repo/clashofclans-client";
    import { untrack } from "svelte";
    import SolarAdd from "~icons/solar/add-linear";
    import SolarDiskette from "~icons/solar/diskette-bold-duotone";

    interface Props {
        clan: Clan | null;
        onSubmit: (payload: ClanPayload) => Promise<string | void>;
        onCancel: () => void;
        /** Not a `bind:this`, which the previous form would clear as it fades out. */
        onOpen: (hasEdits: () => boolean) => void;
    }

    let { clan, onSubmit, onCancel, onOpen }: Props = $props();

    type RoleField = "discordClanRoleId" | "discordMemberRoleId" | "discordElderRoleId" | "discordColeaderRoleId" | "discordLeaderRoleId";

    // Every starting key is submitted, and table rows also carry live clan data.
    function editable(source: Clan) {
        const picks = Object.keys(schema.shape).map((key) => [key, source[key as keyof Clan]]);
        return {
            ...(Object.fromEntries(picks) as z.input<typeof schema>),
            cocClanName: source.cocClanName ?? "",
            discordStrikeChannelId: source.discordStrikeChannelId ?? "",
        };
    }

    const form = spaForm(schema, {
        initial: untrack(() => clan && editable(clan)) ?? undefined,
        onSubmit: (data) => onSubmit({ ...data, cocClanName: data.cocClanName || null, discordStrikeChannelId: data.discordStrikeChannelId || null }),
    });
    const { form: values, attach, submitting } = form;

    const saved = JSON.stringify($values);
    untrack(() => onOpen(() => JSON.stringify($values) !== saved));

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
        const id = $values.discordLeaderId;
        if (!id || members[id]) return;
        searchMembers(id)
            .then(([member]) => (members[id] = member ?? { id, discordId: id, name: "Not in the server" }))
            .catch(() => (members[id] = { id, discordId: id, name: `User ${id}` }));
    });

    const leader = $derived(members[$values.discordLeaderId] ?? null);

    function setLeader(member: ComboboxUser | null) {
        if (member) members[member.id] = member;
        $values.discordLeaderId = member?.id ?? "";
    }
</script>

{#snippet heading(title: string)}
    <h3 class="text-sm font-semibold text-taupe-50">{title}</h3>
{/snippet}

{#snippet fieldSkeleton()}
    <div class="h-10 w-full skeleton rounded-2xl"></div>
{/snippet}

{#snippet roleField(label: string, name: RoleField)}
    <Field {form} {name} {label}>
        {#snippet children(props)}
            {#if discordStatus === "loading"}
                {@render fieldSkeleton()}
            {:else}
                <Select
                    {...props}
                    options={discordStatus === "ready" ? rolesFor($values[name]) : []}
                    bind:value={$values[name]}
                    placeholder={placeholder("Pick a role")}
                    disabled={$submitting || discordStatus !== "ready"}
                />
            {/if}
        {/snippet}
    </Field>
{/snippet}

<form {@attach attach} method="POST" class="flex flex-col gap-7">
    <section class="flex flex-col gap-3">
        {@render heading("Clan")}
        <Field {form} name="cocClanName" label="Name">
            {#snippet children(props)}
                <Input {...props} placeholder="Clan name" autocomplete="off" bind:value={$values.cocClanName} disabled={$submitting} />
            {/snippet}
        </Field>
        <Field {form} name="cocClanTag" label="Tag">
            {#snippet children(props)}
                <Input {...props} placeholder="#2PP0JCCL" autocomplete="off" bind:value={$values.cocClanTag} disabled={$submitting} />
            {/snippet}
        </Field>
        <div class="grid grid-cols-2 items-start gap-3">
            <Field {form} name="cocClanCode" label="Code">
                {#snippet children(props)}
                    <Input {...props} placeholder="main" autocomplete="off" bind:value={$values.cocClanCode} disabled={$submitting} />
                {/snippet}
            </Field>
            <Field {form} name="cocClanLevel" label="Level">
                {#snippet children(props)}
                    <Input {...props} type="number" min={0} placeholder="20" bind:value={$values.cocClanLevel} disabled={$submitting} />
                {/snippet}
            </Field>
        </div>
    </section>

    <section class="flex flex-col gap-3">
        {@render heading("Discord")}
        {#if discordStatus === "error"}
            <div class={cn("flex items-center justify-between gap-3 rounded-2xl py-1.5 pr-1.5 pl-3.5 text-sm", TONE.red)} role="alert">
                {discordError}
                <Button size="sm" onclick={loadDiscordOptions}>Try again</Button>
            </div>
        {/if}
        <Field {form} name="discordLeaderId" label="Leader">
            {#snippet children(props)}
                {#if $values.discordLeaderId && !leader}
                    {@render fieldSkeleton()}
                {:else}
                    <UserCombobox
                        {...props}
                        bind:value={() => leader, setLeader}
                        search={searchMembers}
                        placeholder="Name, username or ID"
                        disabled={$submitting}
                    />
                {/if}
            {/snippet}
        </Field>
        <Field {form} name="discordClanChannelId" label="Clan channel">
            {#snippet children(props)}
                {#if discordStatus === "loading"}
                    {@render fieldSkeleton()}
                {:else}
                    <Select
                        {...props}
                        options={discordStatus === "ready" ? withSaved(channelOptions(channels), $values.discordClanChannelId, "channel") : []}
                        bind:value={$values.discordClanChannelId}
                        placeholder={placeholder("Pick a channel")}
                        disabled={$submitting || discordStatus !== "ready"}
                    />
                {/if}
            {/snippet}
        </Field>
        <Field {form} name="discordStrikeChannelId" label="Strike log channel" help="Strikes and season reminders get posted here.">
            {#snippet children(props)}
                {#if discordStatus === "loading"}
                    {@render fieldSkeleton()}
                {:else}
                    <Select
                        {...props}
                        options={discordStatus === "ready"
                            ? [{ value: "", label: "None" }, ...withSaved(channelOptions(channels), $values.discordStrikeChannelId, "channel")]
                            : []}
                        bind:value={$values.discordStrikeChannelId}
                        placeholder={placeholder("None")}
                        disabled={$submitting || discordStatus !== "ready"}
                    />
                {/if}
            {/snippet}
        </Field>
    </section>

    <section class="flex flex-col gap-3">
        {@render heading("Discord roles")}
        {@render roleField("Clan role", "discordClanRoleId")}
        <div class="grid grid-cols-2 items-start gap-3">
            {@render roleField("Member", "discordMemberRoleId")}
            {@render roleField("Elder", "discordElderRoleId")}
            {@render roleField("Co-leader", "discordColeaderRoleId")}
            {@render roleField("Leader", "discordLeaderRoleId")}
        </div>
    </section>

    <section class="flex flex-col gap-3">
        {@render heading("Requirements")}
        <div class="grid grid-cols-3 items-start gap-3">
            <Field {form} name="attacksRequirement" label="Attacks">
                {#snippet children(props)}
                    <Input {...props} type="number" min={0} bind:value={$values.attacksRequirement} disabled={$submitting} />
                {/snippet}
            </Field>
            <Field {form} name="donationsRequirement" label="Donations">
                {#snippet children(props)}
                    <Input {...props} type="number" min={0} bind:value={$values.donationsRequirement} disabled={$submitting} />
                {/snippet}
            </Field>
            <Field {form} name="clangamesRequirement" label="Clan games">
                {#snippet children(props)}
                    <Input {...props} type="number" min={0} bind:value={$values.clangamesRequirement} disabled={$submitting} />
                {/snippet}
            </Field>
        </div>
    </section>

    <div class="sticky bottom-0 z-10 -my-3 flex flex-col gap-3 bg-taupe-900 py-3 shadow-[0_1.5rem_0_var(--color-taupe-900)]">
        <FormError {form} />
        <div class="flex gap-2">
            <SubmitButton {form} icon={clan ? SolarDiskette : SolarAdd} class="flex-1">
                {clan ? "Save changes" : "Add clan"}
            </SubmitButton>
            <Button variant="ghost" disabled={$submitting} onclick={onCancel}>Cancel</Button>
        </div>
    </div>
</form>
