import { normalizeTag } from "#lib/utils/game.js";
import type { Roster } from "#lib/utils/roster.js";
import type { GetAdminCwlClansResponse } from "@repo/clashofclans-client";

export type CwlClan = GetAdminCwlClansResponse["data"]["clans"][number];

export const dmKey = (clanTag: string, discordId = "all") => `cwl-dm:${clanTag}:${discordId}`;

export function compareRoster(clan: CwlClan, roster: Roster | undefined) {
    if (!roster?.ok) return null;
    const placed = new Set(clan.placed.map((p) => normalizeTag(p.tag)));
    return {
        started: roster.started,
        joined: clan.placed.filter((p) => roster.members.has(normalizeTag(p.tag))),
        missing: clan.placed.filter((p) => !roster.members.has(normalizeTag(p.tag))),
        extra: [...roster.members].filter(([tag]) => !placed.has(tag)).map(([, member]) => member),
    };
}
