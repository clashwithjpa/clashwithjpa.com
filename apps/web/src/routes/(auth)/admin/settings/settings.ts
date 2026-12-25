import type {
    GetAdminSettingsResponse,
    GetCwlPingSettingsResponse,
    GetCwlSeasonsResponse,
    GetDiscordServersResponse,
} from "@repo/clashofclans-client";

export type Settings = NonNullable<GetAdminSettingsResponse["data"]["settings"]>;
export type CwlPing = NonNullable<GetCwlPingSettingsResponse["data"]["settings"]>;
export type DiscordServer = GetDiscordServersResponse["data"]["servers"][number];
export type Season = GetCwlSeasonsResponse["data"]["seasons"][number];

export type SettingsPatch = Partial<Pick<Settings, "applicationsEnabled" | "cwlEnabled" | "siteMaintenanceMode" | "guildId" | "currentCwlSeasonId">>;
export type SaveSettings = (patch: SettingsPatch) => Promise<string | undefined>;
