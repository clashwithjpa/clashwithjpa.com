import type { GetCocPlayerResponse } from "@repo/clashofclans-client";

export type Player = GetCocPlayerResponse["data"]["player"];

export const CLAN_ROLES: Record<string, string> = { member: "Member", admin: "Elder", coLeader: "Co-leader", leader: "Leader" };

/** For comparing tags. The game reads the letter O as a zero, and some saved tags have it. */
export const normalizeTag = (tag: string | null | undefined) => (tag ?? "").trim().toUpperCase().replaceAll("O", "0");

const TAG_LETTERS = "0289PYLQGRJCUV";
export const isTag = (tag: string) => new RegExp(`^#[${TAG_LETTERS}]{3,14}$`).test(tag);

/** Also takes a pasted profile link. */
export function cleanTag(text: string) {
    const fromLink = /[?&]tag=(?:%23|#)?(\w+)/i.exec(text)?.[1];
    const letters = normalizeTag(fromLink ?? text).replace(/[^A-Z0-9]/g, "");
    return letters && `#${letters}`;
}

/** The game writes times without dashes, like `20261221T013607.000Z`. */
export const parseGameTime = (value: string) => new Date(value.replace(/^(\d{4})(\d\d)(\d\d)T(\d\d)(\d\d)/, "$1-$2-$3T$4:$5:"));

const slug = (name: string) => name.toLowerCase().replaceAll(" ", "_");
export const heroUrl = (name: string) => `https://assets.clashk.ing/heroes/${slug(name)}/icon.webp`;
export const equipmentUrl = (name: string) => `https://assets.clashk.ing/equipment/${slug(name)}.webp`;
export const builderHallUrl = (level: number) => `https://assets.clashk.ing/buildings/builder-base/builder_hall/level_${level}.webp`;

export function warLeagueUrl(league: string) {
    const [, tier, division] = /^(\w+) League(?: (I{1,3}))?$/i.exec(league.trim()) ?? [];
    const file = tier ? `${tier.toLowerCase()}_league${division ? `_${division.length}` : ""}` : /^unranked/i.test(league) && "unranked";
    return file ? `https://assets.clashk.ing/leagues/cwl/${file}.png` : null;
}

export const CWL_CLAN_SIZE = 30;

export const homeHeroes = (player: Player | null | undefined) => player?.heroes?.filter((hero) => hero.village === "home") ?? [];

export const lifetime = (player: Player | null | undefined, achievement: string) =>
    player?.achievements?.find((a) => a.name === achievement)?.value ?? null;

export const clanLine = (player: Player) => {
    const role = player.role && CLAN_ROLES[player.role];
    return player.clan ? player.clan.name + (role ? ` · ${role}` : "") : "No clan";
};

export const noClanText = ({ seen, name }: { seen: boolean; name: string | null }) =>
    !seen ? "Not checked yet" : name ? "No clan" : "Not found in game";

export const strikesText = (total: number) => {
    const rounded = Math.round(total * 10) / 10;
    return `${rounded} strike${rounded === 1 ? "" : "s"}`;
};

export const formatWeight = (weight: number | null | undefined, estimated?: boolean) =>
    weight ? `${estimated ? "≈ " : ""}${weight.toLocaleString()}` : "Not known yet";

export const TOTALS_NOTE = "What we counted while they were in our clans, over the last 120 days. Blank if they haven't been in one.";
export const WEIGHT_NOTE =
    "A plain number is FWA's own. ≈ means FWA doesn't have the account, or it was upgraded since, so it's worked out from its levels.";
