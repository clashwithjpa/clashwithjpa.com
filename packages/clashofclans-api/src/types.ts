export interface APIPaging {
    cursors?: APICursors;
}

export interface APICursors {
    after?: string;
    before?: string;
}

export interface APIIcon {
    small: string;

    tiny?: string;

    medium?: string;
}

export interface APILeagueTierIcon {
    small: string;
    large: string;
}

export interface APIBadge {
    small: string;
    large: string;
    medium: string;
}

export interface APISeason {
    /** Both are missing on the running season. */
    id?: string;
    rank?: number;
    trophies: number;
}

export interface APIClanList {
    items: Omit<APIClan, "memberList" | "clanCapital" | "description">[];
    paging: APIPaging;
}

export interface APIChatLanguage {
    name: string;
    id: number;
    languageCode: string;
}

export interface APIClan {
    tag: string;
    name: string;
    type: "open" | "inviteOnly" | "closed";
    description: string;
    location?: APILocation;
    chatLanguage?: APIChatLanguage;
    badgeUrls: APIBadge;
    clanLevel: number;
    clanPoints: number;
    clanBuilderBasePoints: number;
    requiredTrophies: number;
    requiredTownhallLevel?: number;
    requiredLeagueTier?: APILeagueTier;
    requiredBuilderBaseTrophies?: number;
    warFrequency?: "always" | "moreThanOncePerWeek" | "oncePerWeek" | "lessThanOncePerWeek" | "never" | "unknown";
    warWinStreak: number;
    warWins: number;
    warTies?: number;
    warLosses?: number;
    isWarLogPublic: boolean;
    warLeague?: APIWarLeague;
    members: number;
    labels: APILabel[];
    memberList: APIClanMember[];
    clanCapital: APIClanCapital;
    isFamilyFriendly: boolean;
    clanCapitalPoints: number;
    capitalLeague?: APICapitalLeague;
}

export interface APIClanMember {
    name: string;
    tag: string;
    role: "member" | "admin" | "coLeader" | "leader";
    expLevel: number;
    townHallLevel: number;
    league?: APILeague;
    leagueTier?: APILeagueTier;
    builderBaseLeague?: Omit<APILeagueTier, "iconUrls">;
    trophies: number;
    builderBaseTrophies?: number;
    clanRank: number;
    previousClanRank: number;
    donations: number;
    donationsReceived: number;
    playerHouse?: APIPlayerHouse;
}

export interface APIPlayerHouse {
    elements: {
        type: string;
        id: number;
    }[];
}

export interface APIClanCapital {
    capitalHallLevel?: number;
    clanGoldSinkTotal?: number;
    districts?: { id: number; name: string; districtHallLevel: number }[];
}

export interface APIClanMemberList {
    items: APIClanMember[];
    paging: APIPaging;
}

export type APIBattleModifier = "none" | "hardMode" | "minusOne" | "minusTwo" | "minusThree";

export interface APIClanWar {
    state: "notInWar" | "preparation" | "inWar" | "warEnded";
    teamSize: number;
    startTime: string;
    preparationStartTime: string;
    battleModifier?: APIBattleModifier;
    endTime: string;
    clan: APIWarClan;
    opponent: APIWarClan;
    /** This property is not available for CWL */
    attacksPerMember?: number;
    /** Only in CWL, and the same as `startTime`. */
    warStartTime?: string;
}

export interface APIWarClan {
    tag: string;
    name: string;
    badgeUrls: APIBadge;
    clanLevel: number;
    attacks: number;
    stars: number;
    destructionPercentage: number;
    members: APIClanWarMember[];
}

export interface APIClanWarMember {
    tag: string;
    name: string;
    mapPosition: number;
    townhallLevel: number;
    opponentAttacks: number;
    bestOpponentAttack?: APIClanWarAttack;
    attacks?: APIClanWarAttack[];
}

export interface APIClanWarAttack {
    order: number;
    attackerTag: string;
    defenderTag: string;
    stars: number;
    duration: number;
    destructionPercentage: number;
}

export interface APIWarLogClan {
    tag?: string;
    name?: string;
    badgeUrls: APIBadge;
    clanLevel: number;
    attacks?: number;
    stars: number;
    destructionPercentage: number;
    expEarned?: number;
}

export interface APIClanWarLog {
    result?: "win" | "lose" | "tie" | null;
    endTime: string;
    battleModifier?: APIBattleModifier;
    teamSize: number;
    attacksPerMember?: number;
    clan: APIWarLogClan;
    opponent: APIWarLogClan;
}

export interface APIClanWarLogList {
    items: APIClanWarLog[];
    paging: APIPaging;
}

/** A clan without a group gets only the state, so check for `clans` first. */
export type APIClanWarLeagueGroup =
    | {
          state: "preparation" | "inWar" | "ended";
          season: string;
          clans: APIClanWarLeagueClan[];
          rounds: APIClanWarLeagueRound[];
      }
    | { state: "notInWar" | "groupNotFound"; season?: undefined; clans?: undefined; rounds?: undefined };

export interface APIClanWarLeagueClan {
    name: string;
    tag: string;
    clanLevel: number;
    badgeUrls: APIBadge;
    members: APIClanWarLeagueClanMember[];
}

export interface APIClanWarLeagueClanMember {
    name: string;
    tag: string;
    townHallLevel: number;
}

export interface APIClanWarLeagueRound {
    warTags: string[];
}

export interface APICapitalRaidSeason {
    state: "ongoing" | "ended";
    startTime: string;
    endTime: string;
    capitalTotalLoot: number;
    raidsCompleted: number;
    totalAttacks: number;
    enemyDistrictsDestroyed: number;
    offensiveReward: number;
    defensiveReward: number;
    members?: APICapitalRaidSeasonMember[];
    attackLog: APICapitalRaidSeasonAttackLog[];
    defenseLog: APICapitalRaidSeasonDefenseLog[];
}

export interface APICapitalRaidSeasonMember {
    tag: string;
    name: string;
    attacks: number;
    attackLimit: number;
    bonusAttackLimit: number;
    capitalResourcesLooted: number;
}

export interface APICapitalRaidSeasonClan {
    tag: string;
    name: string;
    level: number;
    badgeUrls: {
        small: string;
        large: string;
        medium: string;
    };
}

export interface APICapitalRaidSeasonDistrict {
    id: number;
    name: string;
    districtHallLevel: number;
    destructionPercent: number;
    stars: number;
    attackCount: number;
    totalLooted: number;
    attacks?: APICapitalRaidSeasonAttack[];
}

export interface APICapitalRaidSeasonAttack {
    attacker: { tag: string; name: string };
    destructionPercent: number;
    stars: number;
}

export interface APICapitalRaidSeasonAttackLog {
    defender: APICapitalRaidSeasonClan;
    attackCount: number;
    districtCount: number;
    districtsDestroyed: number;
    districts: APICapitalRaidSeasonDistrict[];
}

export interface APICapitalRaidSeasonDefenseLog {
    attacker: APICapitalRaidSeasonClan;
    attackCount: number;
    districtCount: number;
    districtsDestroyed: number;
    districts: APICapitalRaidSeasonDistrict[];
}

export interface APICapitalRaidSeasons {
    items: APICapitalRaidSeason[];
    paging: APIPaging;
}

export interface APIPlayer {
    name: string;
    tag: string;
    townHallLevel: number;
    townHallWeaponLevel?: number;
    expLevel: number;
    trophies: number;
    bestTrophies: number;
    warStars: number;
    attackWins: number;
    defenseWins: number;
    builderHallLevel?: number;
    builderBaseTrophies?: number;
    bestBuilderBaseTrophies?: number;
    donations: number;
    donationsReceived: number;
    clanCapitalContributions: number;
    role?: string;
    warPreference?: "in" | "out";
    clan?: APIPlayerClan;
    league?: APILeague;
    leagueTier?: APILeagueTier;
    /** `#0` when they had no group. */
    currentLeagueGroupTag?: string;
    /** Unix time in seconds, or 0 outside a ranked season. */
    currentLeagueSeasonId?: number;
    previousLeagueGroupTag?: string;
    previousLeagueSeasonId?: number;
    builderBaseLeague?: {
        id: number;
        name: string;
    };
    legendStatistics?: APILegendStatistics;
    achievements: APIPlayerAchievement[];
    troops: APIPlayerItem[];
    heroes: APIPlayerItem[];
    spells: APIPlayerItem[];
    heroEquipment: APIPlayerItem[];
    labels: APILabel[];
    playerHouse?: APIPlayerHouse;
}

export interface APILegendStatistics {
    previousSeason?: APISeason;
    previousBuilderBaseSeason?: APISeason;
    bestBuilderBaseSeason?: APISeason;
    currentSeason?: APISeason;
    bestSeason?: APISeason;
    legendTrophies: number;
}

export interface APIPlayerClan {
    tag: string;
    name: string;
    clanLevel: number;
    badgeUrls: APIBadge;
}

export type APIVillage = "home" | "builderBase" | "clanCapital";

export interface APIPlayerAchievement {
    name: string;
    stars: number;
    value: number;
    target: number;
    info: string;
    completionInfo: string | null;
    village: APIVillage;
}

export interface APIPlayerItem {
    name: string;
    level: number;
    maxLevel: number;
    superTroopIsActive?: boolean;
    equipment?: APIPlayerItem[];
    village: APIVillage;
}

export interface APIVerifyToken {
    tag: string;
    token: string;
    status: "ok" | "invalid";
}

export interface APIBattleLogEntryList {
    items: APIBattleLogEntry[];
}

export interface APILootEntry {
    name: string;
    amount: number;
}

export interface APIBattleLogEntry {
    battleType: "legend" | "homeVillage" | "ranked";
    attack: boolean;
    armyShareCode: string | null;
    opponentPlayerTag: string | null;
    opponentName?: string | null;
    opponentTownHallLevel?: number | null;
    stars: number;
    destructionPercentage: number;
    lootedResources: APILootEntry[];
    extraLootedResources: APILootEntry[];
    availableLoot: APILootEntry[];
    /** How long it took, in seconds. */
    battleTime?: number;
    battleTimestamp?: string;
}

export interface APILeagueSeasonResult {
    leagueSeasonId: number;
    leagueTrophies: number;
    leagueTierId: number;
    placement: number;
    attackWins: number;
    attackLosses: number;
    attackStars: number;
    defenseWins: number;
    defenseLosses: number;
    defenseStars: number;
    maxBattles: number;
}

export interface APILeagueSeasonResultList {
    items: APILeagueSeasonResult[];
}

export interface APILeagueGroup {
    members: APILeagueGroupMember[];
    parameters?: APILeagueGroupParameters;
    attackLogs: APILeagueBattleLogEntry[];
    defenseLogs: APILeagueBattleLogEntry[];
}

export interface APILeagueGroupMember {
    playerTag: string;
    playerName: string;
    clanTag: string | null;
    clanName: string | null;
    leagueTrophies: number;
    attackWinCount: number;
    attackLoseCount: number;
    defenseWinCount: number;
    defenseLoseCount: number;
}

export interface APILeagueGroupParameters {
    leagueId: number;
    maxBattles: number;
    activeModifier: APIBattleModifier;
    promoteCount: number;
    demoteCount: number;
    seasonId: number;
}

export interface APILeagueBattleLogEntry {
    opponentPlayerTag: string;
    opponentName: string;
    stars: number;
    destructionPercentage: number;
    trophies: number;
    creationTime: string;
}

export interface APILocationList {
    items: APILocation[];
    paging: APIPaging;
}

export interface APILocation {
    localizedName?: string;
    id: number;
    name: string;
    isCountry: boolean;
    countryCode?: string;
}

export interface APIClanRankingList {
    items: APIClanRanking[];
    paging: APIPaging;
}

export interface APIClanRanking {
    clanLevel: number;
    clanPoints: number;
    location: APILocation;
    members: number;
    tag: string;
    name: string;
    rank: number;
    previousRank: number;
    badgeUrls: APIBadge;
}

export interface APIPlayerRankingList {
    items: APIPlayerRanking[];
    paging: APIPaging;
}

export interface APIPlayerRanking {
    tag: string;
    name: string;
    expLevel: number;
    trophies: number;
    attackWins: number;
    defenseWins: number;
    rank: number;
    previousRank: number;
    clan?: Omit<APIPlayerClan, "clanLevel">;
    league?: APILeague;
    leagueTier?: APILeagueTier;
}

export interface APIClanBuilderBaseRankingList {
    items: APIClanBuilderBaseRanking[];
    paging: APIPaging;
}

export interface APIClanBuilderBaseRanking {
    clanLevel: number;
    location: APILocation;
    members: number;
    tag: string;
    name: string;
    rank: number;
    previousRank: number;
    badgeUrls: APIBadge;
    clanBuilderBasePoints: number;
}

export interface APIPlayerBuilderBaseRankingList {
    items: APIPlayerBuilderBaseRanking[];
    paging: APIPaging;
}

export interface APIPlayerBuilderBaseRanking {
    tag: string;
    name: string;
    expLevel: number;
    builderBaseTrophies: number;
    rank: number;
    previousRank: number;
    clan?: Omit<APIPlayerClan, "clanLevel">;
    builderBaseLeague?: {
        id: number;
        name: string;
    };
}

export interface APIClanCapitalRanking {
    clanLevel: number;
    clanPoints?: number;
    location: APILocation;
    members: number;
    tag: string;
    name: string;
    rank: number;
    previousRank: number;
    badgeUrls: APIBadge;
    clanCapitalPoints: number;
}

export interface APIClanCapitalRankingList {
    items: APIClanCapitalRanking[];
    paging: APIPaging;
}

export interface APILeagueTierList {
    items: APILeagueTier[];
    paging: APIPaging;
}

export interface APIBuilderBaseLeagueList {
    items: APIBuilderBaseLeague[];
    paging: APIPaging;
}

export interface APIBuilderBaseLeague {
    id: number;
    name: string;
}

export interface APILeagueTier {
    id: number;
    name: string;
    iconUrls: APILeagueTierIcon;
}

export interface APILeague {
    id: number;
    name: string;
    iconUrls: APIIcon;
}

export interface APILeagueList {
    items: APILeague[];
    paging: APIPaging;
}

export interface APIPlayerSeasonRankingList {
    items: Omit<APIPlayerRanking, "leagueTier">[];
    paging: APIPaging;
}

export interface APILeagueSeasonList {
    items: {
        id: string;
    }[];
    paging: APIPaging;
}

export interface APIWarLeagueList {
    items: APIWarLeague[];
    paging: APIPaging;
}

export interface APIWarLeague {
    id: number;
    name: string;
}

export interface APICapitalLeague {
    id: number;
    name: string;
}

export interface APICapitalLeagueList {
    items: APICapitalLeague[];
    paging: APIPaging;
}

export interface APILabel {
    id: number;
    name: string;
    iconUrls: APIIcon;
}

export interface APILabelList {
    items: APILabel[];
    paging: APIPaging;
}

export interface APIGoldPassSeason {
    startTime: string;
    endTime: string;
}
