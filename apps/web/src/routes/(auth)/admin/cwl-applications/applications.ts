import type { CocAccount } from "#lib/components/CocAccountSidebar.svelte";
import type { GetCwlApplicationsResponse } from "@repo/clashofclans-client";

export type Application = GetCwlApplicationsResponse["data"]["applications"][number] & { discordNickname?: string };

export const accountOf = (app: Application): CocAccount & { name: string } => ({
    id: app.cocAccountId,
    name: app.cocAccountName,
    cocAccountTag: app.cocAccountTag,
    discordUserId: app.discordUserId,
    isExternal: app.isExternal,
    warWeight: app.cocAccountWeight,
    weightEstimated: app.weightEstimated,
    townHall: app.townHall,
    ownerName: app.discordUsername,
    ownerImage: app.image,
    ownerRole: app.ownerRole,
});
