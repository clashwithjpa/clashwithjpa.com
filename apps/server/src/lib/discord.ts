import { config } from "@/lib/config";
import { redis } from "@/lib/redis";
import { getCachedSettings } from "@/lib/settings-cache";

const DISCORD_API = "https://discord.com/api/v10";
const DISCORD_CDN = "https://cdn.discordapp.com";

// Cache the raw guild data (never a "valid" verdict) with short TTLs to avoid rate limits while keeping stale-acceptance windows tiny.
const LIST_TTL = 60;
const MEMBER_OK_TTL = 60;
const MEMBER_MISS_TTL = 15;
const RATE_LIMIT_KEY = "discord:ratelimit";

// Callers fail closed: treat these as "could not verify", not "valid".
export class DiscordRateLimitError extends Error {
    constructor(message = "Discord is rate limited, please retry shortly") {
        super(message);
        this.name = "DiscordRateLimitError";
    }
}

export class DiscordUnavailableError extends Error {
    constructor(message = "Could not reach Discord to verify the provided IDs") {
        super(message);
        this.name = "DiscordUnavailableError";
    }
}

async function discordRequest(path: string): Promise<Response> {
    const cooling = await redis.get(RATE_LIMIT_KEY).catch(() => null);
    if (cooling) throw new DiscordRateLimitError();

    let res: Response;
    try {
        res = await fetch(`${DISCORD_API}${path}`, {
            headers: { Authorization: `Bot ${config.JPA_DISCORD_BOT_TOKEN}` },
            signal: AbortSignal.timeout(10_000),
        });
    } catch (error) {
        throw new DiscordUnavailableError((error as Error)?.message);
    }

    if (res.status === 429) {
        let retryAfter = 1;
        try {
            const body = (await res.clone().json()) as { retry_after?: number };
            if (typeof body.retry_after === "number") retryAfter = Math.ceil(body.retry_after);
        } catch {}
        await redis.set(RATE_LIMIT_KEY, "1", "EX", Math.max(retryAfter, 1)).catch(() => {});
        throw new DiscordRateLimitError();
    }

    return res;
}

async function requireGuildId(): Promise<string> {
    const guildId = (await getCachedSettings())?.guildId;
    if (!guildId) throw new DiscordUnavailableError("Discord guild is not configured. Set the Guild ID in admin settings first.");
    return guildId;
}

type RawGuild = {
    id: string;
    name: string;
    icon?: string | null;
    banner?: string | null;
    approximate_member_count?: number;
    approximate_presence_count?: number;
};

export type BotGuild = {
    id: string;
    name: string;
    iconUrl: string | null;
    bannerUrl: string | null;
    members: number | null;
    online: number | null;
};

export async function getBotGuilds(): Promise<BotGuild[]> {
    const key = "discord:bot-guilds";
    const cached = await redis.get(key).catch(() => null);
    if (cached) return JSON.parse(cached) as BotGuild[];

    const res = await discordRequest("/users/@me/guilds?with_counts=true");
    if (!res.ok) throw new DiscordUnavailableError(`Failed to fetch the bot's servers (HTTP ${res.status})`);

    const guilds = ((await res.json()) as RawGuild[])
        .map(({ id, name, icon, banner, approximate_member_count, approximate_presence_count }) => ({
            id,
            name,
            iconUrl: icon ? `${DISCORD_CDN}/icons/${id}/${icon}.webp?size=128` : null,
            bannerUrl: banner ? `${DISCORD_CDN}/banners/${id}/${banner}.webp?size=600` : null,
            members: approximate_member_count ?? null,
            online: approximate_presence_count ?? null,
        }))
        .sort((a, b) => a.name.localeCompare(b.name));
    // An empty list isn't kept, so the server shows up as soon as the bot is invited.
    if (guilds.length) await redis.set(key, JSON.stringify(guilds), "EX", LIST_TTL).catch(() => {});
    return guilds;
}

type RawRole = { id: string; name: string; color: number; icon?: string | null; position: number; managed: boolean };

async function fetchGuildRoles(guildId: string): Promise<RawRole[]> {
    const key = `discord:guild:${guildId}:role-list`;
    const cached = await redis.get(key).catch(() => null);
    if (cached) return JSON.parse(cached) as RawRole[];

    const res = await discordRequest(`/guilds/${guildId}/roles`);
    if (!res.ok) throw new DiscordUnavailableError(`Failed to fetch guild roles (HTTP ${res.status})`);

    const roles = ((await res.json()) as RawRole[]).map(({ id, name, color, icon, position, managed }) => ({
        id,
        name,
        color,
        icon,
        position,
        managed,
    }));
    await redis.set(key, JSON.stringify(roles), "EX", LIST_TTL).catch(() => {});
    return roles;
}

async function getGuildRoles(guildId: string): Promise<Map<string, string>> {
    return new Map((await fetchGuildRoles(guildId)).map((role) => [role.id, role.name]));
}

export type GuildRole = { id: string; name: string; color: string | null; iconUrl: string | null; managed: boolean };

export async function getGuildRoleOptions(): Promise<GuildRole[]> {
    const guildId = await requireGuildId();
    return (await fetchGuildRoles(guildId))
        .filter((role) => role.id !== guildId) // @everyone shares the guild's ID
        .sort((a, b) => b.position - a.position)
        .map(({ id, name, color, icon, managed }) => ({
            id,
            name,
            color: color ? `#${color.toString(16).padStart(6, "0")}` : null,
            iconUrl: icon ? `${DISCORD_CDN}/role-icons/${id}/${icon}.webp?size=64` : null,
            managed,
        }));
}

type RawChannel = { id: string; name: string; type: number; parent_id?: string | null; position: number };

async function fetchGuildChannels(guildId: string): Promise<RawChannel[]> {
    const key = `discord:guild:${guildId}:channel-list`;
    const cached = await redis.get(key).catch(() => null);
    if (cached) return JSON.parse(cached) as RawChannel[];

    const res = await discordRequest(`/guilds/${guildId}/channels`);
    if (!res.ok) throw new DiscordUnavailableError(`Failed to fetch guild channels (HTTP ${res.status})`);

    const channels = ((await res.json()) as RawChannel[]).map(({ id, name, type, parent_id, position }) => ({ id, name, type, parent_id, position }));
    await redis.set(key, JSON.stringify(channels), "EX", LIST_TTL).catch(() => {});
    return channels;
}

async function getGuildChannels(guildId: string): Promise<Map<string, string>> {
    return new Map((await fetchGuildChannels(guildId)).map((ch) => [ch.id, ch.name]));
}

const CATEGORY = 4;
const MESSAGEABLE = new Set([0, 5]); // text, announcement

export type GuildTextChannel = { id: string; name: string; category: string | null; announcement: boolean };

export async function getGuildTextChannels(): Promise<{ guildId: string; channels: GuildTextChannel[] }> {
    const guildId = await requireGuildId();

    const channels = await fetchGuildChannels(guildId);
    const categories = new Map(channels.filter((ch) => ch.type === CATEGORY).map((ch) => [ch.id, ch]));
    const rank = (ch: RawChannel) => (ch.parent_id ? (categories.get(ch.parent_id)?.position ?? 0) + 1 : 0);

    const text = channels
        .filter((ch) => MESSAGEABLE.has(ch.type))
        .sort((a, b) => rank(a) - rank(b) || a.position - b.position)
        .map((ch) => ({
            id: ch.id,
            name: ch.name,
            category: ch.parent_id ? (categories.get(ch.parent_id)?.name ?? null) : null,
            announcement: ch.type === 5,
        }));
    return { guildId, channels: text };
}

type RawMember = {
    nick?: string | null;
    avatar?: string | null;
    user: { id: string; username: string; global_name?: string | null; avatar?: string | null; bot?: boolean };
};

export type GuildMemberMatch = { id: string; name: string; username: string; avatarUrl: string };

function toMemberMatch(guildId: string, { nick, avatar, user }: RawMember): GuildMemberMatch {
    let avatarUrl = `${DISCORD_CDN}/embed/avatars/${(BigInt(user.id) >> 22n) % 6n}.png`;
    if (avatar) avatarUrl = `${DISCORD_CDN}/guilds/${guildId}/users/${user.id}/avatars/${avatar}.webp?size=64`;
    else if (user.avatar) avatarUrl = `${DISCORD_CDN}/avatars/${user.id}/${user.avatar}.webp?size=64`;
    return { id: user.id, name: nick || user.global_name || user.username, username: user.username, avatarUrl };
}

async function getGuildMember(guildId: string, userId: string): Promise<GuildMemberMatch | null> {
    const key = `discord:guild:${guildId}:member-match:${userId}`;
    const cached = await redis.get(key).catch(() => null);
    if (cached) return JSON.parse(cached) as GuildMemberMatch | null;

    const res = await discordRequest(`/guilds/${guildId}/members/${encodeURIComponent(userId)}`);
    if (res.status === 404) {
        await redis.set(key, "null", "EX", MEMBER_MISS_TTL).catch(() => {});
        return null;
    }
    if (!res.ok) throw new DiscordUnavailableError(`Failed to fetch guild member (HTTP ${res.status})`);

    const member = toMemberMatch(guildId, (await res.json()) as RawMember);
    await redis.set(key, JSON.stringify(member), "EX", MEMBER_OK_TTL).catch(() => {});
    return member;
}

const MEMBER_SEARCH_LIMIT = 10;

export async function searchGuildMembers(query: string): Promise<GuildMemberMatch[]> {
    const guildId = await requireGuildId();
    if (/^\d{17,20}$/.test(query)) {
        const member = await getGuildMember(guildId, query);
        return member ? [member] : [];
    }

    const params = new URLSearchParams({ query, limit: String(MEMBER_SEARCH_LIMIT) });
    const res = await discordRequest(`/guilds/${guildId}/members/search?${params}`);
    if (!res.ok) throw new DiscordUnavailableError(`Failed to search guild members (HTTP ${res.status})`);
    return ((await res.json()) as RawMember[]).filter((member) => !member.user.bot).map((member) => toMemberMatch(guildId, member));
}

type GuildMember = { nick?: string | null; user?: { id?: string; username?: string } };

// Requires the privileged GUILD_MEMBERS intent.
async function fetchAllGuildMembers(): Promise<GuildMember[]> {
    const guildId = await requireGuildId();

    const members: GuildMember[] = [];
    let after = "0";
    for (;;) {
        const res = await discordRequest(`/guilds/${guildId}/members?limit=1000&after=${after}`);
        if (!res.ok) throw new DiscordUnavailableError(`Failed to fetch guild members (HTTP ${res.status})`);

        const page = (await res.json()) as GuildMember[];
        members.push(...page);

        if (page.length < 1000) break;
        after = page[page.length - 1]!.user!.id!;
    }
    return members;
}

export async function getGuildUsernames(): Promise<Map<string, string>> {
    const usernames = new Map<string, string>();
    for (const m of await fetchAllGuildMembers()) if (m.user?.id && m.user.username) usernames.set(m.user.id, m.user.username);
    return usernames;
}

type GuildMembers = Record<string, string | null>;

const membersKey = (guildId: string) => `discord:guild:${guildId}:members`;

const MEMBERS_TTL = 3600;

export async function refreshGuildMembers(): Promise<GuildMembers> {
    const guildId = await requireGuildId();
    const members: GuildMembers = {};
    for (const m of await fetchAllGuildMembers()) if (m.user?.id) members[m.user.id] = m.nick ?? null;
    await redis.set(membersKey(guildId), JSON.stringify(members), "EX", MEMBERS_TTL).catch(() => {});
    return members;
}

let refreshing: Promise<GuildMembers> | undefined;

async function getGuildMembers(): Promise<GuildMembers> {
    const cached = await redis.get(membersKey(await requireGuildId())).catch(() => null);
    if (cached) return JSON.parse(cached) as GuildMembers;
    return (refreshing ??= refreshGuildMembers().finally(() => (refreshing = undefined)));
}

export async function getGuildNicknames(): Promise<Record<string, string>> {
    return Object.fromEntries(Object.entries(await getGuildMembers()).filter((entry): entry is [string, string] => !!entry[1]));
}

export const getGuildMemberIds = async () => Object.keys(await getGuildMembers());

export type DiscordIdInput = {
    discordClanRoleId?: string | null;
    discordMemberRoleId?: string | null;
    discordElderRoleId?: string | null;
    discordColeaderRoleId?: string | null;
    discordLeaderRoleId?: string | null;
    discordClanChannelId?: string | null;
    discordStrikeChannelId?: string | null;
    discordLeaderId?: string | null;
};

export type FieldResult = { valid: boolean; name?: string; reason?: string };
export type VerifyResult = { ok: boolean; results: Record<string, FieldResult> };

const ROLE_FIELDS = ["discordClanRoleId", "discordMemberRoleId", "discordElderRoleId", "discordColeaderRoleId", "discordLeaderRoleId"] as const;

const FIELD_LABELS: Record<string, string> = {
    discordClanRoleId: "Clan role",
    discordMemberRoleId: "Member role",
    discordElderRoleId: "Elder role",
    discordColeaderRoleId: "Co-leader role",
    discordLeaderRoleId: "Leader role",
    discordClanChannelId: "Clan channel",
    discordStrikeChannelId: "Strike log channel",
    discordLeaderId: "Leader user",
};

export function discordFieldLabel(field: string): string {
    return FIELD_LABELS[field] ?? field;
}

export async function verifyClanDiscordIds(input: DiscordIdInput): Promise<VerifyResult> {
    const guildId = await requireGuildId();

    const results: Record<string, FieldResult> = {};

    const usesRole = ROLE_FIELDS.some((f) => input[f]?.trim());
    if (usesRole) {
        const roles = await getGuildRoles(guildId);
        for (const field of ROLE_FIELDS) {
            const id = input[field]?.trim();
            if (!id) continue;
            const name = roles.get(id);
            results[field] = name ? { valid: true, name } : { valid: false, reason: "Role not found in this server" };
        }
    }

    for (const field of ["discordClanChannelId", "discordStrikeChannelId"] as const) {
        const channelId = input[field]?.trim();
        if (!channelId) continue;
        const name = (await getGuildChannels(guildId)).get(channelId);
        results[field] = name ? { valid: true, name: `#${name}` } : { valid: false, reason: "Channel not found in this server" };
    }

    const userId = input.discordLeaderId?.trim();
    if (userId) {
        const name = (await getGuildMember(guildId, userId))?.name;
        results.discordLeaderId = name ? { valid: true, name } : { valid: false, reason: "User is not a member of this server" };
    }

    const ok = Object.values(results).every((r) => r.valid);
    return { ok, results };
}

export async function assertClanDiscordIds(input: DiscordIdInput): Promise<string | null> {
    if (!Object.entries(input).some(([field, value]) => field.startsWith("discord") && value !== undefined)) return null;
    const { ok, results } = await verifyClanDiscordIds(input);
    if (ok) return null;
    const invalid = Object.entries(results)
        .filter(([, r]) => !r.valid)
        .map(([field]) => discordFieldLabel(field));
    return `Invalid Discord ${invalid.length === 1 ? "ID" : "IDs"}: ${invalid.join(", ")}. They must exist in the server.`;
}
