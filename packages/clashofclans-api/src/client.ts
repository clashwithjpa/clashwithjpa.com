import RedisClient from "ioredis";
import { RedisCache } from "./cache";
import { LANES, RequestScheduler, type Lane, type SchedulerOptions, type Ticket } from "./scheduler";
import { gameTag } from "./tag";
import type {
    APIBattleLogEntryList,
    APIBuilderBaseLeague,
    APIBuilderBaseLeagueList,
    APICapitalLeague,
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
    APILeague,
    APILeagueGroup,
    APILeagueList,
    APILeagueSeasonList,
    APILeagueSeasonResultList,
    APILeagueTier,
    APILeagueTierList,
    APILocation,
    APILocationList,
    APIPlayer,
    APIPlayerBuilderBaseRankingList,
    APIPlayerRankingList,
    APIPlayerSeasonRankingList,
    APIVerifyToken,
    APIWarLeague,
    APIWarLeagueList,
} from "./types";

const REQUEST_TIMEOUT_MS = 15_000;
const PERSON_WAIT_MS = 10_000;
const ENDED_WAR_TTL_SECONDS = 24 * 60 * 60;
const MAX_TTL_SECONDS = 10 * 60;
// Failures that usually pass. 0 is a request that never got an answer.
const RETRY_STATUSES = [0, 429, 500, 502, 504];

export interface ClashOfClansAPIConfig {
    baseUrl: string;

    apiToken: string;

    redis: string | RedisClient;

    rateLimit?: SchedulerOptions;

    cacheTTL?: number;

    lane?: () => Lane;

    onPlayer?: (player: APIPlayer) => void;
    onClan?: (clan: APIClan) => void;
}

type Flight = { promise: Promise<unknown>; lane: Lane; ticket: Ticket | null };
type RequestOptions<T> = {
    query?: Record<string, string>;
    body?: unknown;
    cacheTTL?: (data: T) => number | undefined;
    onFresh?: (data: T) => void;
};
type SavedError = { $error: { status: number; body: string } };

const isSavedError = (value: unknown): value is SavedError => typeof value === "object" && value !== null && "$error" in value;
const isPerson = (lane: Lane) => lane !== "live" && lane !== "sync";
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Someone at a page gets an error instead of a long wait. The request goes on, so the next try finds its answer. */
function inTime<T>(answer: Promise<T>, path: string): Promise<T> {
    let timer: ReturnType<typeof setTimeout>;
    const late = new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new ClashAPIError(0, "Took too long", path)), PERSON_WAIT_MS);
    });
    return Promise.race([answer, late]).finally(() => clearTimeout(timer));
}

export class ClashOfClansAPI {
    private baseUrl: string;
    private apiToken: string;
    private cache: RedisCache;
    private scheduler: RequestScheduler;
    private lane: () => Lane;
    private config: ClashOfClansAPIConfig;
    private cacheTTL: number;
    private ownsRedis: boolean;
    private redis: RedisClient;
    private pending = new Map<string, Flight>();

    constructor(config: ClashOfClansAPIConfig) {
        this.baseUrl = config.baseUrl.replace(/\/+$/, "");
        this.apiToken = config.apiToken;
        this.cacheTTL = config.cacheTTL ?? 120;

        this.ownsRedis = typeof config.redis === "string";
        this.redis = typeof config.redis === "string" ? new RedisClient(config.redis) : config.redis;
        this.cache = new RedisCache(this.redis);
        this.scheduler = new RequestScheduler(config.rateLimit);
        this.lane = config.lane ?? (() => "member");
        this.config = config;
    }

    private encodeTag(tag: string): string {
        return encodeURIComponent(gameTag(tag));
    }

    at(lane: Lane): ClashOfClansAPI {
        return Object.assign(Object.create(this) as ClashOfClansAPI, { lane: () => lane });
    }

    private async request<T>(method: "GET" | "POST", path: string, options: RequestOptions<T> = {}): Promise<T> {
        const lane = this.lane();
        if (method !== "GET") return (await this.send<T>(method, path, options, { lane, ticket: null })).data;

        const key = `${path}?${new URLSearchParams(options.query)}`;
        const running = this.pending.get(key);
        if (running) {
            if (LANES.indexOf(lane) < LANES.indexOf(running.lane)) {
                running.lane = lane;
                if (running.ticket) this.scheduler.promote(running.ticket, lane);
            }
            const answer = running.promise as Promise<T>;
            return isPerson(lane) ? inTime(answer, path) : answer;
        }

        const flight: Flight = { promise: Promise.resolve(), lane, ticket: null };
        const promise = this.load<T>(path, options, flight).finally(() => this.pending.delete(key));
        flight.promise = promise;
        this.pending.set(key, flight);
        return isPerson(lane) ? inTime(promise, path) : promise;
    }

    private async load<T>(path: string, options: RequestOptions<T>, flight: Flight): Promise<T> {
        const { query } = options;
        const cached = await this.cache.get<T | SavedError>(path, query);
        if (isSavedError(cached)) throw new ClashAPIError(cached.$error.status, cached.$error.body, path);
        if (cached !== null) return cached;
        try {
            const { data, maxAge } = await this.send<T>("GET", path, options, flight);
            const ttl = options.cacheTTL?.(data) ?? Math.min(maxAge ?? this.cacheTTL, MAX_TTL_SECONDS);
            if (ttl > 0) await this.cache.set(path, data, ttl, query);
            options.onFresh?.(data);
            return data;
        } catch (error) {
            if (error instanceof ClashAPIError && (error.status === 403 || error.status === 404) && !error.tokenRefused) {
                const { status, body, maxAge } = error;
                await this.cache.set(path, { $error: { status, body } } satisfies SavedError, Math.min(maxAge || 60, MAX_TTL_SECONDS), query);
            }
            throw error;
        }
    }

    private async send<T>(method: "GET" | "POST", path: string, options: RequestOptions<T>, flight: Omit<Flight, "promise">) {
        for (let attempt = 1; ; attempt++) {
            flight.ticket = this.scheduler.enqueue(flight.lane);
            await flight.ticket.ready;
            try {
                const answer = await this.fetch<T>(method, path, options);
                this.scheduler.succeeded();
                return answer;
            } catch (error) {
                if (!(error instanceof ClashAPIError)) throw error;
                const { status, retryAfterMs } = error;
                if (status === 429) this.scheduler.throttled(retryAfterMs);
                else if (status === 503 || error.tokenRefused) this.scheduler.pauseSync();

                const person = isPerson(flight.lane);
                // The game never handled a 429, so even a POST can go again.
                const retry = method === "GET" ? RETRY_STATUSES.includes(status) : status === 429;
                if (!retry || attempt >= (person ? 2 : 4) || (person && error.timedOut)) throw error;
                await sleep((person ? 200 : 1000) * 2 ** (attempt - 1) * (0.75 + Math.random() / 2));
            }
        }
    }

    private async fetch<T>(method: "GET" | "POST", path: string, { query, body }: RequestOptions<T>): Promise<{ data: T; maxAge?: number }> {
        const params = new URLSearchParams(query).toString();
        try {
            const response = await fetch(`${this.baseUrl}${path}${params && `?${params}`}`, {
                method,
                signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
                headers: {
                    Authorization: `Bearer ${this.apiToken}`,
                    Accept: "application/json",
                    ...(body ? { "Content-Type": "application/json" } : {}),
                },
                ...(body ? { body: JSON.stringify(body) } : {}),
            });
            const age = /max-age=(\d+)/.exec(response.headers.get("cache-control") ?? "")?.[1];
            const maxAge = age === undefined ? undefined : Number(age);

            if (!response.ok) {
                const error = new ClashAPIError(response.status, await response.text().catch(() => "Unknown error"), path);
                error.maxAge = maxAge;
                const wait = Number(response.headers.get("retry-after"));
                if (wait > 0) error.retryAfterMs = Math.min(wait, 60) * 1000;
                throw error;
            }
            return { data: (await response.json()) as T, maxAge };
        } catch (error) {
            if (error instanceof ClashAPIError) throw error;
            throw new ClashAPIError(0, error instanceof Error ? error.message : String(error), path, { cause: error });
        }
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
        return this.request<APIClan>("GET", `/v1/clans/${this.encodeTag(clanTag)}`, { onFresh: this.config.onClan });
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

    async getCurrentWar(clanTag: string): Promise<APIClanWar> {
        return this.request<APIClanWar>("GET", `/v1/clans/${this.encodeTag(clanTag)}/currentwar`);
    }

    async getCWLGroup(clanTag: string): Promise<APIClanWarLeagueGroup> {
        return this.request<APIClanWarLeagueGroup>("GET", `/v1/clans/${this.encodeTag(clanTag)}/currentwar/leaguegroup`);
    }

    async getCWLWar(warTag: string): Promise<APIClanWar> {
        return this.request<APIClanWar>("GET", `/v1/clanwarleagues/wars/${this.encodeTag(warTag)}`, {
            cacheTTL: (war) => (war.state === "warEnded" ? ENDED_WAR_TTL_SECONDS : undefined),
        });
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
        return this.request<APIPlayer>("GET", `/v1/players/${this.encodeTag(playerTag)}`, { onFresh: this.config.onPlayer });
    }

    async verifyPlayerToken(playerTag: string, token: string): Promise<APIVerifyToken> {
        return this.request<APIVerifyToken>("POST", `/v1/players/${this.encodeTag(playerTag)}/verifytoken`, {
            body: { token },
        });
    }

    async getPlayerBattleLog(playerTag: string): Promise<APIBattleLogEntryList> {
        return this.request<APIBattleLogEntryList>("GET", `/v1/players/${this.encodeTag(playerTag)}/battlelog`);
    }

    async getPlayerLeagueHistory(playerTag: string): Promise<APILeagueSeasonResultList> {
        return this.request<APILeagueSeasonResultList>("GET", `/v1/players/${this.encodeTag(playerTag)}/leaguehistory`);
    }

    /** The group's tag and season are on the player. The battles in it are that player's own. */
    async getLeagueGroup(groupTag: string, seasonId: number, playerTag: string): Promise<APILeagueGroup> {
        return this.request<APILeagueGroup>("GET", `/v1/leaguegroup/${this.encodeTag(groupTag)}/${seasonId}`, {
            query: { playerTag: gameTag(playerTag) },
        });
    }

    async getLeagues(query?: { limit?: number; after?: string; before?: string }): Promise<APILeagueList> {
        const params: Record<string, string> = {};
        if (query) {
            for (const [key, value] of Object.entries(query)) {
                if (value !== undefined) params[key] = String(value);
            }
        }
        return this.request<APILeagueList>("GET", "/v1/leagues", { query: params });
    }

    async getLeague(leagueId: number): Promise<APILeague> {
        return this.request<APILeague>("GET", `/v1/leagues/${leagueId}`);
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

    async getLeagueTier(leagueTierId: number): Promise<APILeagueTier> {
        return this.request<APILeagueTier>("GET", `/v1/leaguetiers/${leagueTierId}`);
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

    async getWarLeague(leagueId: number): Promise<APIWarLeague> {
        return this.request<APIWarLeague>("GET", `/v1/warleagues/${leagueId}`);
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

    async getCapitalLeague(leagueId: number): Promise<APICapitalLeague> {
        return this.request<APICapitalLeague>("GET", `/v1/capitalleagues/${leagueId}`);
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

    async getBuilderBaseLeague(leagueId: number): Promise<APIBuilderBaseLeague> {
        return this.request<APIBuilderBaseLeague>("GET", `/v1/builderbaseleagues/${leagueId}`);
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
        this.scheduler.destroy();
        if (this.ownsRedis) await this.redis.quit();
    }
}

export class ClashAPIError extends Error {
    /** HTTP status, or 0 when the request never got a full response. */
    public status: number;
    public body: string;
    public path: string;
    public maxAge?: number;
    public retryAfterMs?: number;

    constructor(status: number, body: string, path: string, options?: ErrorOptions) {
        super(`CoC API error ${status} on ${path}: ${body}`, options);
        this.name = "ClashAPIError";
        this.status = status;
        this.body = body;
        this.path = path;
    }

    /** Only a clan's wars can be private. Any other 403 means the game doesn't accept our token. */
    get tokenRefused(): boolean {
        return this.status === 403 && !/\/(warlog|currentwar)\b/.test(this.path);
    }

    get timedOut(): boolean {
        return this.cause instanceof Error && this.cause.name === "TimeoutError";
    }
}
