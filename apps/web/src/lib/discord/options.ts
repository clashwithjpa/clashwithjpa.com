import type { Option } from "#lib/components/ui/Select.svelte";
import type { GetAdminClanDiscordOptionsResponse } from "@repo/clashofclans-client";
import SolarHashtag from "~icons/solar/hashtag-linear";
import SolarMegaphone from "~icons/solar/megaphone-bold-duotone";

export type GuildRole = GetAdminClanDiscordOptionsResponse["data"]["roles"][number];
export type GuildChannel = GetAdminClanDiscordOptionsResponse["data"]["channels"][number];

export const channelOptions = (channels: GuildChannel[]): Option[] =>
    channels.map((channel) => ({
        value: channel.id,
        label: channel.name,
        icon: channel.announcement ? SolarMegaphone : SolarHashtag,
        hint: channel.category ?? undefined,
    }));

export const roleOptions = (roles: GuildRole[]): Option[] =>
    roles.map((role) => ({
        value: role.id,
        label: role.name,
        ...(role.iconUrl ? { icon: role.iconUrl } : { color: role.color ?? "var(--color-taupe-400)" }),
    }));
