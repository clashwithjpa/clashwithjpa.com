import type { Option } from "#lib/components/ui/Select.svelte";
import type { GetAdminClanDiscordOptionsResponse } from "@repo/clashofclans-client";
import TablerHash from "~icons/tabler/hash";
import TablerSpeakerphone from "~icons/tabler/speakerphone";

export type GuildRole = GetAdminClanDiscordOptionsResponse["data"]["roles"][number];
export type GuildChannel = GetAdminClanDiscordOptionsResponse["data"]["channels"][number];

export const channelOptions = (channels: GuildChannel[]): Option[] =>
    channels.map((channel) => ({
        value: channel.id,
        label: channel.name,
        icon: channel.announcement ? TablerSpeakerphone : TablerHash,
        hint: channel.category ?? undefined,
    }));

export const roleOptions = (roles: GuildRole[]): Option[] =>
    roles.map((role) => ({
        value: role.id,
        label: role.name,
        ...(role.iconUrl ? { icon: role.iconUrl } : { color: role.color ?? "var(--color-stone-400)" }),
    }));
