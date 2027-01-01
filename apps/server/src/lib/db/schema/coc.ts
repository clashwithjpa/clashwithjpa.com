import type { StrikeNoticeItem, StrikeRule } from "@/lib/strikes/rules";
import { relations, sql } from "drizzle-orm";
import { boolean, check, index, integer, jsonb, pgEnum, pgTable, primaryKey, real, serial, text, timestamp, unique } from "drizzle-orm/pg-core";
import { account, apikey, user } from "./ba-auth";

export const cwlSeasonTable = pgTable("cwl_season_table", {
    id: serial("id").primaryKey(),
    name: text("name").notNull(),
    month: text("month").notNull(),
    year: integer("year").notNull(),
    // The game's date for this CWL, since a month can hold two.
    gameSeason: text("game_season"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
});

export const settingsTable = pgTable(
    "settings_table",
    {
        id: integer("id").primaryKey().default(1),
        applicationsEnabled: boolean("applications_enabled").notNull().default(false),
        cwlEnabled: boolean("cwl_enabled").notNull().default(false),
        siteMaintenanceMode: boolean("site_maintenance_mode").notNull().default(false),
        rulesContent: text("rules_content"),
        privacyContent: text("privacy_content"),
        guildId: text("guild_id"),
        currentCwlSeasonId: integer("current_cwl_season_id").references(() => cwlSeasonTable.id, { onDelete: "set null" }),
        updatedAt: timestamp("updated_at").defaultNow(),
        cwlPingEnabled: boolean("cwl_ping_enabled").notNull().default(false),
        cwlPingChannelId: text("cwl_ping_channel_id"),
        cwlPingIntervalMinutes: integer("cwl_ping_interval_minutes").notNull().default(5),
        cwlPingLastRunAt: timestamp("cwl_ping_last_run_at"),
        cwlPingLastRunSummary: text("cwl_ping_last_run_summary"),
    },
    (t) => [check("settings_table_single_row", sql`${t.id} = 1`)],
);

export const baseInfoTable = pgTable("base_info_table", {
    id: serial("id").primaryKey(),
    cocBaseLevel: text("coc_base_level").notNull().unique(),
    cocBaseLink: text("coc_base_link").notNull(),
    cocBaseImageLink: text("coc_base_image_link").notNull(),
});

export const cocAccountTable = pgTable(
    "coc_account_table",
    {
        id: serial("id").primaryKey(),
        discordUserId: text("discord_user_id")
            .notNull()
            .references(() => account.accountId, { onDelete: "cascade" }),
        cocAccountTag: text("coc_account_tag").notNull().unique(),
        warWeight: integer("war_weight").notNull().default(0),
        isExternal: boolean("is_external").notNull().default(false),
        townHall: integer("town_hall").notNull().default(0),
        capitalGoldLooted: integer("capital_gold_looted"),
        capitalGoldContributed: integer("capital_gold_contributed"),
        playerName: text("player_name"),
        clanTag: text("clan_tag"),
        clanName: text("clan_name"),
        clanBadge: text("clan_badge"),
        clanRole: text("clan_role"),
        seenAt: timestamp("seen_at"),
        warPreference: text("war_preference").$type<"in" | "out">(),
        levels: integer("levels").array(),
        levelsAt: timestamp("levels_at"),
        fwaWeight: integer("fwa_weight"),
        fwaLevels: integer("fwa_levels").array(),
    },
    (t) => [index("coc_account_discord_user_id_idx").on(t.discordUserId)],
);

export const clanInfoTable = pgTable(
    "clan_info_table",
    {
        id: serial("id").primaryKey(),
        cocClanCode: text("coc_clan_code").notNull().unique(),
        cocClanName: text("coc_clan_name"),
        cocClanLevel: integer("coc_clan_level"),
        cocClanTag: text("coc_clan_tag").notNull().unique(),
        cocClanBadge: text("coc_clan_badge"),
        discordClanRoleId: text("discord_clan_role_id").notNull(),
        discordClanChannelId: text("discord_clan_channel_id").notNull(),
        discordStrikeChannelId: text("discord_strike_channel_id"),
        discordMemberRoleId: text("discord_member_role_id").notNull(),
        discordElderRoleId: text("discord_elder_role_id").notNull(),
        discordColeaderRoleId: text("discord_coleader_role_id").notNull(),
        discordLeaderRoleId: text("discord_leader_role_id").notNull(),
        discordLeaderId: text("discord_leader_id").notNull(),
        attacksRequirement: integer("attacks_requirement").notNull(),
        donationsRequirement: integer("donations_requirement").notNull(),
        clangamesRequirement: integer("clangames_requirement").notNull(),
    },
    (t) => [
        index("clan_info_coc_clan_code_idx").on(t.cocClanCode),
        index("clan_info_coc_clan_tag_idx").on(t.cocClanTag),
        index("clan_info_coc_clan_level_idx").on(t.cocClanLevel),
    ],
);

export const clanApplicationStatusEnum = pgEnum("clan_application_status", ["pending", "accepted", "rejected"]);
export const clanApplicationTable = pgTable("clan_application_table", {
    id: serial("id").primaryKey(),
    cocAccountTag: text("coc_account_tag").notNull().unique(),
    cocAccountData: jsonb("coc_account_data").notNull(),
    discordUserId: text("discord_user_id").notNull(),
    status: clanApplicationStatusEnum("status").notNull().default("pending"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
});

export const cwlClanInfoTable = pgTable(
    "cwl_clan_info_table",
    {
        cocClanTag: text("coc_clan_tag").notNull().primaryKey(),
        cocClanName: text("coc_clan_name").notNull(),
        cocClanLeague: text("coc_clan_league").notNull(),
        cocClanLeader: text("coc_clan_leader").notNull(),
        cocClanLeaderTag: text("coc_clan_leader_tag"),
        cocClanLeaderTownHall: integer("coc_clan_leader_town_hall"),
        cocClanBadge: text("coc_clan_badge"),
    },
    (t) => [index("cwl_clan_info_coc_clan_tag_idx").on(t.cocClanTag)],
);

export const cwlApplicationTable = pgTable(
    "cwl_application_table",
    {
        id: serial("id").primaryKey(),
        discordUserId: text("discord_user_id")
            .notNull()
            .references(() => account.accountId, { onDelete: "cascade" }),
        discordUsername: text("discord_username").notNull(),
        cocAccountName: text("coc_account_name").notNull(),
        cocAccountTag: text("coc_account_tag")
            .notNull()
            .references(() => cocAccountTable.cocAccountTag, { onDelete: "cascade" }),
        cocAccountClan: text("coc_account_clan"),
        seasonId: integer("season_id")
            .notNull()
            .references(() => cwlSeasonTable.id, { onDelete: "cascade" }),
        preferenceNum: integer("preference_num").notNull(),
        appliedAt: timestamp("applied_at").notNull().defaultNow(),
        assignedTo: text("assigned_to").references(() => cwlClanInfoTable.cocClanTag, {
            onDelete: "cascade",
        }),
    },
    (t) => [
        unique("cwl_table_accountTag_preferenceNum_season_unique").on(t.cocAccountTag, t.preferenceNum, t.seasonId),
        unique("cwl_table_userId_preferenceNum_season_unique").on(t.discordUserId, t.preferenceNum, t.seasonId),
        unique("cwl_table_accountTag_season_unique").on(t.cocAccountTag, t.seasonId),
        index("cwl_application_discord_user_id_idx").on(t.discordUserId),
        index("cwl_application_assigned_to_idx").on(t.assignedTo),
        index("cwl_application_season_id_idx").on(t.seasonId),
    ],
);

// No FK on discordUserId or cocAccountTag: a bonus outlives the account, and the constraint made past winners undeletable.
export const cwlBonusTable = pgTable(
    "cwl_bonus_table",
    {
        discordUserId: text("discord_user_id").notNull(),
        seasonId: integer("season_id")
            .notNull()
            .references(() => cwlSeasonTable.id, { onDelete: "cascade" }),
        cocAccountTag: text("coc_account_tag"),
        awardedAt: timestamp("awarded_at").notNull().defaultNow(),
    },
    (t) => [primaryKey({ columns: [t.discordUserId, t.seasonId] }), index("cwl_bonus_season_id_idx").on(t.seasonId)],
);

export type CwlDay = {
    warTag: string;
    state: "preparation" | "inWar" | "warEnded";
    // Null if they haven't attacked.
    lineup: Record<string, { stars: number; destruction: number } | null>;
};

// The game forgets a season once the next one starts.
export const cwlRosterTable = pgTable(
    "cwl_roster_table",
    {
        seasonId: integer("season_id")
            .notNull()
            .references(() => cwlSeasonTable.id, { onDelete: "cascade" }),
        clanTag: text("clan_tag").notNull(),
        members: jsonb("members").$type<{ tag: string; name: string; townHall: number }[]>().notNull(),
        days: jsonb("days").$type<(CwlDay | null)[]>().notNull(),
        updatedAt: timestamp("updated_at").notNull().defaultNow(),
    },
    (t) => [primaryKey({ columns: [t.seasonId, t.clanTag] })],
);

export const cwlRelations = relations(cwlApplicationTable, ({ one }) => ({
    assignedClan: one(cwlClanInfoTable, {
        fields: [cwlApplicationTable.assignedTo],
        references: [cwlClanInfoTable.cocClanTag],
    }),
    cocAccount: one(cocAccountTable, {
        fields: [cwlApplicationTable.cocAccountTag],
        references: [cocAccountTable.cocAccountTag],
    }),
}));

export const accountCocRelations = relations(account, ({ many }) => ({
    cocAccounts: many(cocAccountTable),
}));

export const cocAccountRelations = relations(cocAccountTable, ({ one, many }) => ({
    user: one(account, {
        fields: [cocAccountTable.discordUserId],
        references: [account.accountId],
    }),
    cwlApplications: many(cwlApplicationTable),
}));

// No FKs, so audit entries survive deletion of whatever they reference.
export const auditLogTable = pgTable(
    "audit_log_table",
    {
        id: serial("id").primaryKey(),
        actorId: text("actor_id"),
        action: text("action").notNull(),
        targetType: text("target_type"),
        targetId: text("target_id"),
        subjects: jsonb("subjects").$type<unknown[]>(),
        changes: jsonb("changes").$type<unknown[]>(),
        items: jsonb("items").$type<unknown[]>(),
        context: jsonb("context").$type<Record<string, unknown>>(),
        metadata: jsonb("metadata"),
        // "web" | "api"
        source: text("source").notNull().default("web"),
        apiKeyId: text("api_key_id"),
        apiKeyName: text("api_key_name"),
        createdAt: timestamp("created_at").notNull().defaultNow(),
    },
    (t) => [
        index("audit_log_created_at_idx").on(t.createdAt.desc()),
        index("audit_log_actor_id_idx").on(t.actorId, t.createdAt.desc()),
        index("audit_log_target_idx").on(t.targetType, t.targetId, t.createdAt.desc()),
        index("audit_log_action_idx").on(t.action, t.createdAt.desc()),
        index("audit_log_source_idx").on(t.source, t.createdAt.desc()),
        index("audit_log_subjects_idx").using("gin", t.subjects.op("jsonb_path_ops")),
    ],
);

// Keyed by end time, the one thing every source agrees on. `data` is null for wars only known from the public war log.
export const clanWarTable = pgTable(
    "clan_war_table",
    {
        id: serial("id").primaryKey(),
        clanTag: text("clan_tag").notNull(),
        state: text("state").notNull(),
        result: text("result"),
        source: text("source").notNull(),
        teamSize: integer("team_size").notNull(),
        attacksPerMember: integer("attacks_per_member").notNull().default(2),
        battleModifier: text("battle_modifier"),
        preparationStartTime: timestamp("preparation_start_time"),
        startTime: timestamp("start_time"),
        endTime: timestamp("end_time").notNull(),
        opponentTag: text("opponent_tag"),
        opponentName: text("opponent_name"),
        opponentBadge: text("opponent_badge"),
        clanStars: integer("clan_stars").notNull().default(0),
        clanDestruction: real("clan_destruction").notNull().default(0),
        clanAttacks: integer("clan_attacks").notNull().default(0),
        opponentStars: integer("opponent_stars").notNull().default(0),
        opponentDestruction: real("opponent_destruction").notNull().default(0),
        opponentAttacks: integer("opponent_attacks").notNull().default(0),
        data: jsonb("data"),
        // Attack order -> ISO time the tracker first saw it. The CoC API has no attack timestamps, so this is the only clock the feed has.
        attackSeenAt: jsonb("attack_seen_at").$type<Record<string, string | null>>().notNull().default({}),
        trackedSince: timestamp("tracked_since"),
        createdAt: timestamp("created_at").notNull().defaultNow(),
        updatedAt: timestamp("updated_at").notNull().defaultNow(),
    },
    (t) => [unique("clan_war_clan_end_unique").on(t.clanTag, t.endTime), index("clan_war_clan_end_idx").on(t.clanTag, t.endTime.desc())],
);

export const strikeConfigTable = pgTable("strike_config_table", {
    clanTag: text("clan_tag")
        .primaryKey()
        .references(() => clanInfoTable.cocClanTag, { onDelete: "cascade", onUpdate: "cascade" }),
    kickAt: real("kick_at").notNull(),
    rules: jsonb("rules").$type<StrikeRule[]>().notNull(),
    // Days of the month a strike comes off, in UTC.
    reduceDays: jsonb("reduce_days").$type<number[]>().notNull(),
    resetMonths: integer("reset_months").notNull(),
    reducedUntil: timestamp("reduced_until").notNull().defaultNow(),
    updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

export const strikePostTable = pgTable(
    "strike_post_table",
    {
        id: serial("id").primaryKey(),
        clanTag: text("clan_tag")
            .notNull()
            .references(() => clanInfoTable.cocClanTag, { onDelete: "cascade", onUpdate: "cascade" }),
        // "strikes" | "notice"
        kind: text("kind").notNull(),
        note: text("note"),
        items: jsonb("items").$type<StrikeNoticeItem[]>(),
        endsAt: timestamp("ends_at"),
        createdBy: text("created_by").references(() => user.id, { onDelete: "set null" }),
        // "off" | "sending" | "sent" | "failed"
        discordState: text("discord_state").notNull().default("off"),
        discordError: text("discord_error"),
        createdAt: timestamp("created_at").notNull().defaultNow(),
    },
    (t) => [index("strike_post_clan_idx").on(t.clanTag, t.createdAt.desc())],
);

// A ledger: strikes add points, rewards and scheduled reductions take them off. No FK on the player, so it outlives an unlinked account.
export const strikeTable = pgTable(
    "strike_table",
    {
        id: serial("id").primaryKey(),
        clanTag: text("clan_tag")
            .notNull()
            .references(() => clanInfoTable.cocClanTag, { onDelete: "cascade", onUpdate: "cascade" }),
        playerTag: text("player_tag").notNull(),
        playerName: text("player_name").notNull(),
        points: real("points").notNull(),
        reason: text("reason").notNull(),
        context: text("context"),
        sourceKey: text("source_key"),
        postId: integer("post_id").references(() => strikePostTable.id, { onDelete: "set null" }),
        createdAt: timestamp("created_at").notNull().defaultNow(),
    },
    (t) => [
        unique("strike_clan_source_unique").on(t.clanTag, t.sourceKey),
        index("strike_clan_created_idx").on(t.clanTag, t.createdAt),
        index("strike_player_idx").on(t.playerTag),
    ],
);

export const strikeSkipTable = pgTable(
    "strike_skip_table",
    {
        clanTag: text("clan_tag")
            .notNull()
            .references(() => clanInfoTable.cocClanTag, { onDelete: "cascade", onUpdate: "cascade" }),
        sourceKey: text("source_key").notNull(),
        createdAt: timestamp("created_at").notNull().defaultNow(),
    },
    (t) => [primaryKey({ columns: [t.clanTag, t.sourceKey] })],
);

// The game wipes these counters every season, so the last values seen are kept per season.
export const clanSeasonStatTable = pgTable(
    "clan_season_stat_table",
    {
        clanTag: text("clan_tag")
            .notNull()
            .references(() => clanInfoTable.cocClanTag, { onDelete: "cascade", onUpdate: "cascade" }),
        seasonId: text("season_id").notNull(),
        playerTag: text("player_tag").notNull(),
        playerName: text("player_name").notNull(),
        townHall: integer("town_hall").notNull(),
        donated: integer("donated").notNull().default(0),
        received: integer("received").notNull().default(0),
        // Lifetime attack wins. The game's own season counter stays at 0 for most players.
        winsStart: integer("wins_start"),
        winsEnd: integer("wins_end"),
        firstSeenAt: timestamp("first_seen_at").notNull().defaultNow(),
        updatedAt: timestamp("updated_at").notNull().defaultNow(),
    },
    (t) => [primaryKey({ columns: [t.clanTag, t.seasonId, t.playerTag] })],
);

// Lifetime Clan Games points from the player's achievement, first and latest seen each month. The difference is what they scored.
export const clanGamesStatTable = pgTable(
    "clan_games_stat_table",
    {
        month: text("month").notNull(),
        playerTag: text("player_tag").notNull(),
        startPoints: integer("start_points").notNull(),
        endPoints: integer("end_points").notNull(),
        firstSeenAt: timestamp("first_seen_at").notNull().defaultNow(),
        updatedAt: timestamp("updated_at").notNull().defaultNow(),
    },
    (t) => [primaryKey({ columns: [t.month, t.playerTag] })],
);

export const apiKeyUsageTable = pgTable(
    "api_key_usage_table",
    {
        id: serial("id").primaryKey(),
        keyId: text("key_id")
            .notNull()
            .references(() => apikey.id, { onDelete: "cascade" }),
        userId: text("user_id"),
        method: text("method").notNull(),
        path: text("path").notNull(),
        status: integer("status").notNull(),
        durationMs: integer("duration_ms").notNull(),
        createdAt: timestamp("created_at").notNull().defaultNow(),
    },
    (t) => [index("api_key_usage_key_created_idx").on(t.keyId, t.createdAt.desc()), index("api_key_usage_created_at_idx").on(t.createdAt.desc())],
);
