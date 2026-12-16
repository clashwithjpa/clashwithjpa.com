import RedisClient from "ioredis";
import { RedisCache } from "./cache";
import { RateLimiter } from "./rate-limiter";
import type {
    APIBattleLogEntryList,
    APIBuilderBaseLeagueList,
    APICapitalLeagueList,
    APICapitalRaidSeasons,
    APIClan,
    APIClanBuilderBaseRankingList,
    APIClanCapitalRankingList,
    APIClanList,
    APIClanMemberList,
    APIClanRankingList,
    APIClanWar,
    APIClanWarLeagueGroup,
    APIClanWarLogList,
    APIGoldPassSeason,
    APILabelList,
    APILeagueSeasonList,
    APILeagueTierList,
    APILocation,
    APILocationList,
    APIPlayer,
    APIPlayerBuilderBaseRankingList,
    APIPlayerRankingList,
    APIPlayerSeasonRankingList,
    APIVerifyToken,
    APIWarLeagueList,
} from "./types";

export interface ClashOfClansAPIConfig {
    baseUrl: string;

    apiToken: string;

    redisUrl: string;

    rateLimit?: {
        maxTokens?: number;
        refillRate?: number;
    };

    cacheTTL?: number;
}

export class ClashOfClansAPI {
    private baseUrl: string;
    private apiToken: string;
    private cache: RedisCache;
    private rateLimiter: RateLimiter;
    private cacheTTL: number;
    private redis: RedisClient;

    constructor(config: ClashOfClansAPIConfig) {
        this.baseUrl = config.baseUrl.replace(/\/+$/, "");
        this.apiToken = config.apiToken;
        this.cacheTTL = config.cacheTTL ?? 120;

        this.redis = new RedisClient(config.redisUrl);
        this.cache = new RedisCache(this.redis);
        this.rateLimiter = new RateLimiter(config.rateLimit);
    }

    private encodeTag(tag: string): string {
        return encodeURIComponent(tag);
    }

    private async request<T>(
        method: "GET" | "POST",
        path: string,
        options?: {
            query?: Record<string, string>;
            body?: unknown;
            cacheTTL?: number;
        },
    ): Promise<T> {
        const query = options?.query;
        const ttl = options?.cacheTTL ?? this.cacheTTL;

        if (method === "GET") {
            const cached = await this.cache.get<T>(path, query);
            if (cached !== null) {
                return cached;
            }
        }

        await this.rateLimiter.acquire();

        let url = `${this.baseUrl}${path}`;
        if (query && Object.keys(query).length > 0) {
            const params = new URLSearchParams(query);
            url += `?${params.toString()}`;
        }

        let data: T;
        try {
            const response = await fetch(url, {
                method,
                headers: {
                    Authorization: `Bearer ${this.apiToken}`,
                    Accept: "application/json",
                    ...(options?.body ? { "Content-Type": "application/json" } : {}),
                },
                ...(options?.body ? { body: JSON.stringify(options.body) } : {}),
            });

            if (!response.ok) {
                const errorBody = await response.text().catch(() => "Unknown error");
                throw new ClashAPIError(response.status, errorBody, path);
            }

            data = (await response.json()) as T;
        } catch (error) {
            if (error instanceof ClashAPIError) throw error;
            throw new ClashAPIError(0, error instanceof Error ? error.message : String(error), path, { cause: error });
        }

        if (method === "GET") {
            await this.cache.set(path, data, ttl, query);
        }

        return data;
    }

    async searchClans(query: {
        name?: string;
        warFrequency?: string;
        locationId?: number;
        minMembers?: number;
        maxMembers?: number;
        minClanPoints?: number;
        minClanLevel?: number;
        limit?: number;
        after?: string;
        before?: string;
    }): Promise<APIClanList> {
        const params: Record<string, string> = {};
        for (const [key, value] of Object.entries(query)) {
            if (value !== undefined) params[key] = String(value);
        }
        return this.request<APIClanList>("GET", "/v1/clans", { query: params });
    }

    async getClan(clanTag: string): Promise<APIClan> {
        return this.request<APIClan>("GET", `/v1/clans/${this.encodeTag(clanTag)}`);
    }

    async getClanMembers(clanTag: string, query?: { limit?: number; after?: string; before?: string }): Promise<APIClanMemberList> {
        const params: Record<string, string> = {};
        if (query) {
            for (const [key, value] of Object.entries(query)) {
                if (value !== undefined) params[key] = String(value);
            }
        }
        return this.request<APIClanMemberList>("GET", `/v1/clans/${this.encodeTag(clanTag)}/members`, { query: params });
    }

    async getClanWarLog(clanTag: string, query?: { limit?: number; after?: string; before?: string }): Promise<APIClanWarLogList> {
        const params: Record<string, string> = {};
        if (query) {
            for (const [key, value] of Object.entries(query)) {
                if (value !== undefined) params[key] = String(value);
            }
        }
        return this.request<APIClanWarLogList>("GET", `/v1/clans/${this.encodeTag(clanTag)}/warlog`, { query: params });
    }

    async getCurrentWar(clanTag: string, options?: { cacheTTL?: number }): Promise<APIClanWar> {
        return this.request<APIClanWar>("GET", `/v1/clans/${this.encodeTag(clanTag)}/currentwar`, options);
    }

    async getCWLGroup(clanTag: string): Promise<APIClanWarLeagueGroup> {
        return this.request<APIClanWarLeagueGroup>("GET", `/v1/clans/${this.encodeTag(clanTag)}/currentwar/leaguegroup`);
    }

    async getCWLWar(warTag: string): Promise<APIClanWar> {
        return this.request<APIClanWar>("GET", `/v1/clanwarleagues/wars/${this.encodeTag(warTag)}`);
    }

    async getCapitalRaidSeasons(clanTag: string, query?: { limit?: number; after?: string; before?: string }): Promise<APICapitalRaidSeasons> {
        const params: Record<string, string> = {};
        if (query) {
            for (const [key, value] of Object.entries(query)) {
                if (value !== undefined) params[key] = String(value);
            }
        }
        return this.request<APICapitalRaidSeasons>("GET", `/v1/clans/${this.encodeTag(clanTag)}/capitalraidseasons`, {
            query: params,
        });
    }

    async getPlayer(playerTag: string): Promise<APIPlayer> {
        return this.request<APIPlayer>("GET", `/v1/players/${this.encodeTag(playerTag)}`);
    }

    async verifyPlayerToken(playerTag: string, token: string): Promise<APIVerifyToken> {
        return this.request<APIVerifyToken>("POST", `/v1/players/${this.encodeTag(playerTag)}/verifytoken`, {
            body: { token },
        });
    }

    async getPlayerBattleLog(playerTag: string): Promise<APIBattleLogEntryList> {
        return this.request<APIBattleLogEntryList>("GET", `/v1/players/${this.encodeTag(playerTag)}/battlelog`);
    }

    async getLeagueTiers(query?: { limit?: number; after?: string; before?: string }): Promise<APILeagueTierList> {
        const params: Record<string, string> = {};
        if (query) {
            for (const [key, value] of Object.entries(query)) {
                if (value !== undefined) params[key] = String(value);
            }
        }
        return this.request<APILeagueTierList>("GET", "/v1/leaguetiers", { query: params });
    }

    async getLeagueSeasons(leagueId: number, query?: { limit?: number; after?: string; before?: string }): Promise<APILeagueSeasonList> {
        const params: Record<string, string> = {};
        if (query) {
            for (const [key, value] of Object.entries(query)) {
                if (value !== undefined) params[key] = String(value);
            }
        }
        return this.request<APILeagueSeasonList>("GET", `/v1/leagues/${leagueId}/seasons`, { query: params });
    }

    async getLeagueSeasonRankings(
        leagueId: number,
        seasonId: string,
        query?: { limit?: number; after?: string; before?: string },
    ): Promise<APIPlayerSeasonRankingList> {
        const params: Record<string, string> = {};
        if (query) {
            for (const [key, value] of Object.entries(query)) {
                if (value !== undefined) params[key] = String(value);
            }
        }
        return this.request<APIPlayerSeasonRankingList>("GET", `/v1/leagues/${leagueId}/seasons/${seasonId}`, {
            query: params,
        });
    }

    async getWarLeagues(query?: { limit?: number; after?: string; before?: string }): Promise<APIWarLeagueList> {
        const params: Record<string, string> = {};
        if (query) {
            for (const [key, value] of Object.entries(query)) {
                if (value !== undefined) params[key] = String(value);
            }
        }
        return this.request<APIWarLeagueList>("GET", "/v1/warleagues", { query: params });
    }

    async getCapitalLeagues(query?: { limit?: number; after?: string; before?: string }): Promise<APICapitalLeagueList> {
        const params: Record<string, string> = {};
        if (query) {
            for (const [key, value] of Object.entries(query)) {
                if (value !== undefined) params[key] = String(value);
            }
        }
        return this.request<APICapitalLeagueList>("GET", "/v1/capitalleagues", { query: params });
    }

    async getBuilderBaseLeagues(query?: { limit?: number; after?: string; before?: string }): Promise<APIBuilderBaseLeagueList> {
        const params: Record<string, string> = {};
        if (query) {
            for (const [key, value] of Object.entries(query)) {
                if (value !== undefined) params[key] = String(value);
            }
        }
        return this.request<APIBuilderBaseLeagueList>("GET", "/v1/builderbaseleagues", { query: params });
    }

    async getLocations(query?: { limit?: number; after?: string; before?: string }): Promise<APILocationList> {
        const params: Record<string, string> = {};
        if (query) {
            for (const [key, value] of Object.entries(query)) {
                if (value !== undefined) params[key] = String(value);
            }
        }
        return this.request<APILocationList>("GET", "/v1/locations", { query: params });
    }

    async getLocation(locationId: number): Promise<APILocation> {
        return this.request<APILocation>("GET", `/v1/locations/${locationId}`);
    }

    async getClanRankings(locationId: number, query?: { limit?: number; after?: string; before?: string }): Promise<APIClanRankingList> {
        const params: Record<string, string> = {};
        if (query) {
            for (const [key, value] of Object.entries(query)) {
                if (value !== undefined) params[key] = String(value);
            }
        }
        return this.request<APIClanRankingList>("GET", `/v1/locations/${locationId}/rankings/clans`, { query: params });
    }

    async getPlayerRankings(locationId: number, query?: { limit?: number; after?: string; before?: string }): Promise<APIPlayerRankingList> {
        const params: Record<string, string> = {};
        if (query) {
            for (const [key, value] of Object.entries(query)) {
                if (value !== undefined) params[key] = String(value);
            }
        }
        return this.request<APIPlayerRankingList>("GET", `/v1/locations/${locationId}/rankings/players`, {
            query: params,
        });
    }

    async getClanBuilderBaseRankings(
        locationId: number,
        query?: { limit?: number; after?: string; before?: string },
    ): Promise<APIClanBuilderBaseRankingList> {
        const params: Record<string, string> = {};
        if (query) {
            for (const [key, value] of Object.entries(query)) {
                if (value !== undefined) params[key] = String(value);
            }
        }
        return this.request<APIClanBuilderBaseRankingList>("GET", `/v1/locations/${locationId}/rankings/clans-builder-base`, { query: params });
    }

    async getPlayerBuilderBaseRankings(
        locationId: number,
        query?: { limit?: number; after?: string; before?: string },
    ): Promise<APIPlayerBuilderBaseRankingList> {
        const params: Record<string, string> = {};
        if (query) {
            for (const [key, value] of Object.entries(query)) {
                if (value !== undefined) params[key] = String(value);
            }
        }
        return this.request<APIPlayerBuilderBaseRankingList>("GET", `/v1/locations/${locationId}/rankings/players-builder-base`, { query: params });
    }

    async getCapitalRankings(locationId: number, query?: { limit?: number; after?: string; before?: string }): Promise<APIClanCapitalRankingList> {
        const params: Record<string, string> = {};
        if (query) {
            for (const [key, value] of Object.entries(query)) {
                if (value !== undefined) params[key] = String(value);
            }
        }
        return this.request<APIClanCapitalRankingList>("GET", `/v1/locations/${locationId}/rankings/capitals`, {
            query: params,
        });
    }

    async getClanLabels(query?: { limit?: number; after?: string; before?: string }): Promise<APILabelList> {
        const params: Record<string, string> = {};
        if (query) {
            for (const [key, value] of Object.entries(query)) {
                if (value !== undefined) params[key] = String(value);
            }
        }
        return this.request<APILabelList>("GET", "/v1/labels/clans", { query: params });
    }

    async getPlayerLabels(query?: { limit?: number; after?: string; before?: string }): Promise<APILabelList> {
        const params: Record<string, string> = {};
        if (query) {
            for (const [key, value] of Object.entries(query)) {
                if (value !== undefined) params[key] = String(value);
            }
        }
        return this.request<APILabelList>("GET", "/v1/labels/players", { query: params });
    }

    async getGoldPassSeason(): Promise<APIGoldPassSeason> {
        return this.request<APIGoldPassSeason>("GET", "/v1/goldpass/seasons/current");
    }

    async destroy(): Promise<void> {
        this.rateLimiter.destroy();
        await this.redis.quit();
    }
}

export class ClashAPIError extends Error {
    /** HTTP status, or 0 when the request never got a full response. */
    public status: number;
    public body: string;
    public path: string;

    constructor(status: number, body: string, path: string, options?: ErrorOptions) {
        super(`CoC API error ${status} on ${path}: ${body}`, options);
        this.name = "ClashAPIError";
        this.status = status;
        this.body = body;
        this.path = path;
    }
}
