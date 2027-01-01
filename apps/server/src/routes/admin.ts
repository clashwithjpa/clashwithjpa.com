import {
    AUDIT_ACTIONS,
    AUDIT_ENTITY_TYPES,
    AUDIT_SOURCES,
    AUDIT_TARGET_TYPES,
    diffFields,
    entity,
    logAction,
    ref,
    textDiff,
    userEntity,
    type AuditChange,
} from "@/lib/audit";
import { isAdmin, isReviewer, isSuperadmin } from "@/lib/auth/functions";
import { cocClient, reportCocError } from "@/lib/coc";
import { cwlClanValues, findAccount } from "@/lib/coc/players";
import { runCwlPingCheck, sendTestPing } from "@/lib/cwl/ping";
import { getDbErrorMessage } from "@/lib/db/error";
import {
    addCocAccount,
    addCwlApplication,
    assignCwlApplication,
    assignCwlApplicationsBulk,
    createClan,
    createCwlClan,
    createCwlSeason,
    deleteAcceptedClanApplications,
    deleteClan,
    deleteClanApplication,
    deleteCocAccount,
    deleteCocAccountsBulk,
    deleteCwlApplicationsBulk,
    deleteCwlClan,
    deleteCwlSeason,
    disableApiKeysForUser,
    DuplicateSeasonNameError,
    getAdminUsers,
    getAllClans,
    getAllCocAccounts,
    getAllCwlApplications,
    getAllCwlClans,
    getAuditLog,
    getAuditLogAround,
    getAuditLogEntry,
    getBonusData,
    getBonusLedger,
    getClanApplications,
    getCocAccountsForUser,
    getCwlClanBoard,
    getCwlPingSettings,
    getCwlSeasonsWithCounts,
    getCwlStats,
    getDiscordAccountId,
    getRolesByDiscordIds,
    getSettings,
    getUserNameById,
    getUsersWithDiscordAccounts,
    AccountLinkedElsewhereError,
    MissingDiscordAccountError,
    isCocAccountLinked,
    renameCwlSeason,
    resolveFamilyClanTag,
    setPrivacy,
    setRules,
    setUserApiAccess,
    setUserDiscordUsername,
    setUserSeasonBonus,
    SHEET_STAT_FIELDS,
    syncCocAccountStats,
    syncCocAccountWarWeights,
    updateClan,
    updateClanApplicationStatus,
    updateCocAccountExternal,
    updateCocAccountStats,
    updateCocAccountWarWeight,
    updateCwlClan,
    updateCwlPingSettings,
    updateSettings,
    type AuditLookup,
} from "@/lib/db/functions";
import {
    assertClanDiscordIds,
    DiscordRateLimitError,
    DiscordUnavailableError,
    getBotGuilds,
    getGuildMemberIds,
    getGuildNicknames,
    getGuildRoleOptions,
    getGuildTextChannels,
    getGuildUsernames,
    searchGuildMembers,
    verifyClanDiscordIds,
} from "@/lib/discord";
import { hasAccessAuthMiddleware } from "@/lib/http/middlewares";
import { describeRoute } from "@/lib/http/openapi";
import { invalidateSettingsCache } from "@/lib/settings-cache";
import { ErrorResponseSchema, rowId, SuccessResponseSchema, type AppEnv } from "@/lib/types";
import { getUserOverview } from "@/lib/user-overview";
import { maxPermLevel, permLevel, ROLES } from "@repo/auth-shared";
import * as Sentry from "@sentry/node";
import { parse } from "csv-parse/sync";
import { Hono } from "hono";
import { resolver, validator as zValidator } from "hono-openapi";
import z4 from "zod/v4";

const app = new Hono<AppEnv>();

const listUsersQuerySchema = z4.object({
    id: z4.string().min(1).optional(),
    search: z4.string().optional(),
    role: z4.string().optional(),
    // These flags aren't `coerce.boolean()` like the others: it reads "false" as true.
    apiAccess: z4.stringbool().optional(),
    banned: z4.stringbool().optional(),
    inServer: z4.stringbool().optional(),
    limit: z4.coerce.number().int().min(1).max(200).default(50),
    offset: z4.coerce.number().int().min(0).default(0),
    sortBy: z4.string().optional(),
    sortDirection: z4.enum(["asc", "desc"]).optional(),
});
app.get(
    "/users",
    hasAccessAuthMiddleware(isAdmin),
    describeRoute({
        operationId: "getAdminUsers",
        role: "Admin",
        description:
            "Lists users with case-insensitive search across name and Discord id. Filter by user id, role, and by apiAccess, banned or inServer (true/false). Who is in the Discord server can be up to 10 minutes old, and `serverCounts` is null when Discord can't be reached.",
        tags: ["admin"],
        responses: {
            200: {
                description: "Users.",
                content: {
                    "application/json": {
                        schema: resolver(
                            SuccessResponseSchema(
                                z4.object({
                                    users: z4.array(z4.unknown()),
                                    total: z4.number(),
                                    roleCounts: z4.record(z4.string(), z4.number()),
                                    apiAccessCounts: z4.object({ granted: z4.number(), none: z4.number() }),
                                    bannedCount: z4.number(),
                                    serverCounts: z4.object({ in: z4.number(), out: z4.number() }).nullable(),
                                }),
                            ),
                        ),
                    },
                },
            },
            401: { description: "Unauthorized.", content: { "application/json": { schema: resolver(ErrorResponseSchema) } } },
            503: {
                description: "Discord unavailable, only when filtering by inServer.",
                content: { "application/json": { schema: resolver(ErrorResponseSchema) } },
            },
            500: { description: "Server error.", content: { "application/json": { schema: resolver(ErrorResponseSchema) } } },
        },
    }),
    zValidator("query", listUsersQuerySchema),
    async (c) => {
        try {
            // Only the superadmin sees emails, and a narrowly scoped key of theirs doesn't widen that.
            const apiKey = c.get("apiKey");
            const { success: isRoot } = await isSuperadmin(c.get("user")?.id);
            const canSeeEmail = isRoot && (!apiKey || maxPermLevel(apiKey.permissions?.jpa) >= permLevel(isSuperadmin.perm));
            const query = c.req.valid("query");
            const memberIds = await getGuildMemberIds().catch((error) => {
                if (error instanceof DiscordRateLimitError || error instanceof DiscordUnavailableError) return null;
                throw error;
            });
            if (query.inServer !== undefined && !memberIds)
                return c.json({ success: false, error: "Discord can't be reached, so who is in the server isn't known right now" }, 503);
            const result = await getAdminUsers({ ...query, memberIds, includeEmail: canSeeEmail });
            return c.json({ success: true, data: result });
        } catch (error) {
            Sentry.captureException(error);
            return c.json({ success: false, error: "Failed to fetch users" }, 500);
        }
    },
);

const apiAccessPathSchema = z4.object({
    userid: z4.string().min(1, "userid is required"),
});
const apiAccessBodySchema = z4.object({
    enabled: z4.boolean(),
});
const apiAccessData = z4.object({
    userId: z4.string(),
    apiAccess: z4.boolean(),
    disabledKeys: z4.number(),
});
app.put(
    "/users/:userid/api-access",
    hasAccessAuthMiddleware(isSuperadmin),
    describeRoute({
        operationId: "setUserApiAccess",
        role: "Superadmin",
        description: "Grants or revokes a user's ability to create API keys. Revoking also disables all of their existing keys.",
        tags: ["admin"],
        responses: {
            200: {
                description: "API access updated.",
                content: { "application/json": { schema: resolver(SuccessResponseSchema(apiAccessData)) } },
            },
            401: { description: "Unauthorized.", content: { "application/json": { schema: resolver(ErrorResponseSchema) } } },
            404: { description: "User not found.", content: { "application/json": { schema: resolver(ErrorResponseSchema) } } },
            500: { description: "Server error.", content: { "application/json": { schema: resolver(ErrorResponseSchema) } } },
        },
    }),
    zValidator("param", apiAccessPathSchema),
    zValidator("json", apiAccessBodySchema),
    async (c) => {
        try {
            const { userid } = c.req.valid("param");
            const { enabled } = c.req.valid("json");

            const updated = await setUserApiAccess(userid, enabled);
            if (!updated) return c.json({ success: false, error: "User not found" }, 404);

            const disabledKeys = enabled ? 0 : await disableApiKeysForUser(userid);

            logAction(c, {
                action: enabled ? "user.api_access_granted" : "user.api_access_revoked",
                targetType: "user",
                targetId: userid,
                subjects: [userEntity({ id: userid }, "target")],
                changes: diffFields({ apiAccess: updated.previousApiAccess }, { apiAccess: enabled }, ["apiAccess"]),
                metadata: disabledKeys ? { disabledKeys } : undefined,
                onlyIfChanged: true,
            });

            return c.json({ success: true, data: { userId: userid, apiAccess: enabled, disabledKeys } });
        } catch (error) {
            Sentry.captureException(error);
            return c.json({ success: false, error: "Failed to update API access" }, 500);
        }
    },
);

const getUserCocAccountsPathSchema = z4.object({
    userid: z4.string().min(1, "userid is required"),
});
const getUserCocAccountsData = z4.object({
    accounts: z4.array(
        z4.object({
            id: z4.number(),
            discordUserId: z4.string(),
            cocAccountTag: z4.string(),
            warWeight: z4.number(),
            isExternal: z4.boolean(),
            playerName: z4.string().nullable(),
            townHall: z4.number(),
        }),
    ),
});
app.get(
    "/users/:userid/coc-accounts",
    hasAccessAuthMiddleware(isAdmin),
    describeRoute({
        operationId: "getUserCocAccountsByUserId",
        role: "Admin",
        description: "Fetches the linked Clash of Clans accounts for a user by Better Auth userId.",
        tags: ["admin"],
        responses: {
            200: {
                description: "User's COC accounts.",
                content: { "application/json": { schema: resolver(SuccessResponseSchema(getUserCocAccountsData)) } },
            },
            401: { description: "Unauthorized.", content: { "application/json": { schema: resolver(ErrorResponseSchema) } } },
            500: { description: "Server error.", content: { "application/json": { schema: resolver(ErrorResponseSchema) } } },
        },
    }),
    zValidator("param", getUserCocAccountsPathSchema),
    async (c) => {
        try {
            const accounts = await getCocAccountsForUser(c.req.param("userid"));
            return c.json({ success: true, data: { accounts } });
        } catch (error) {
            Sentry.captureException(error);
            return c.json({ success: false, error: "Failed to fetch user's COC accounts" }, 500);
        }
    },
);

const userOverviewData = z4.object({
    accounts: z4.array(
        z4.object({
            id: z4.number(),
            cocAccountTag: z4.string(),
            name: z4.string().nullable(),
            townHall: z4.number(),
            warWeight: z4.number(),
            isExternal: z4.boolean(),
            clan: z4.object({ name: z4.string(), badge: z4.string().nullable(), role: z4.string().nullable() }).nullable(),
            seen: z4.boolean(),
            strikes: z4.number(),
        }),
    ),
    strikes: z4.object({ total: z4.number(), atLimit: z4.boolean() }),
    cwl: z4.object({ season: z4.string(), applied: z4.number(), placed: z4.number() }).nullable(),
    clanGames: z4.number().nullable(),
});
app.get(
    "/users/:userid/overview",
    hasAccessAuthMiddleware(isAdmin),
    describeRoute({
        operationId: "getUserOverview",
        role: "Admin",
        description:
            "A member at a glance: linked accounts with their clan as last seen in game, current strikes, CWL placement this season and clan games points this month.",
        tags: ["admin"],
        responses: {
            200: { description: "Overview.", content: { "application/json": { schema: resolver(SuccessResponseSchema(userOverviewData)) } } },
            401: { description: "Unauthorized.", content: { "application/json": { schema: resolver(ErrorResponseSchema) } } },
            500: { description: "Server error.", content: { "application/json": { schema: resolver(ErrorResponseSchema) } } },
        },
    }),
    zValidator("param", getUserCocAccountsPathSchema),
    async (c) => {
        try {
            return c.json({ success: true, data: await getUserOverview(c.req.valid("param").userid) });
        } catch (error) {
            Sentry.captureException(error);
            return c.json({ success: false, error: "Failed to fetch the member's overview" }, 500);
        }
    },
);

const clanApplicationSchema = z4.object({
    id: z4.number(),
    cocAccountTag: z4.string(),
    cocAccountData: z4.unknown(),
    discordUserId: z4.string(),
    status: z4.enum(["pending", "accepted", "rejected"]),
    createdAt: z4.date(),
    image: z4.string().nullable(),
    discordUsername: z4.string().nullable(),
    discordRole: z4.string().nullable(),
});

const getJoinApplicationsQuerySchema = z4.object({
    status: z4.enum(["pending", "accepted", "rejected"]).optional(),
    search: z4.string().trim().max(100).optional(),
    limit: z4.coerce.number().int().min(1).max(200).default(50),
    offset: z4.coerce.number().int().min(0).default(0),
});
const getJoinApplicationsData = z4.object({
    applications: z4.array(clanApplicationSchema),
    total: z4.number(),
});
app.get(
    "/join-applications",
    hasAccessAuthMiddleware(isReviewer),
    describeRoute({
        operationId: "getJoinApplications",
        role: "Reviewer",
        description: "Lists clan join applications with optional status filter, search (tag, player, clan, Discord name or ID) and pagination.",
        tags: ["admin"],
        responses: {
            200: {
                description: "Applications.",
                content: { "application/json": { schema: resolver(SuccessResponseSchema(getJoinApplicationsData)) } },
            },
            401: { description: "Unauthorized.", content: { "application/json": { schema: resolver(ErrorResponseSchema) } } },
            500: { description: "Server error.", content: { "application/json": { schema: resolver(ErrorResponseSchema) } } },
        },
    }),
    zValidator("query", getJoinApplicationsQuerySchema),
    async (c) => {
        try {
            const result = await getClanApplications(c.req.valid("query"));
            return c.json({ success: true, data: result });
        } catch (error) {
            Sentry.captureException(error);
            return c.json({ success: false, error: "Failed to fetch join applications" }, 500);
        }
    },
);

const updateJoinApplicationPathSchema = z4.object({
    id: rowId,
});
const updateJoinApplicationBodySchema = z4.object({
    status: z4.enum(["pending", "accepted", "rejected"]),
});
const updateJoinApplicationData = z4.object({
    application: clanApplicationSchema,
});
app.put(
    "/join-applications/:id",
    hasAccessAuthMiddleware(isReviewer),
    describeRoute({
        operationId: "updateJoinApplicationStatus",
        role: "Reviewer",
        description: "Updates the status of a clan join application (accept/reject/pending).",
        tags: ["admin"],
        responses: {
            200: {
                description: "Updated application.",
                content: { "application/json": { schema: resolver(SuccessResponseSchema(updateJoinApplicationData)) } },
            },
            401: { description: "Unauthorized.", content: { "application/json": { schema: resolver(ErrorResponseSchema) } } },
            404: { description: "Not found.", content: { "application/json": { schema: resolver(ErrorResponseSchema) } } },
            500: { description: "Server error.", content: { "application/json": { schema: resolver(ErrorResponseSchema) } } },
        },
    }),
    zValidator("param", updateJoinApplicationPathSchema),
    zValidator("json", updateJoinApplicationBodySchema),
    async (c) => {
        try {
            const { id } = c.req.valid("param");
            const { status } = c.req.valid("json");
            const result = await updateClanApplicationStatus(id, status);
            if (!result) return c.json({ success: false, error: "Application not found" }, 404);
            const { application, previousStatus, effects } = result;
            const changes: AuditChange[] = [{ field: "status", before: previousStatus, after: status }];
            if (effects.accountLinked) changes.push({ field: "linkedAccount", before: null, after: application.cocAccountTag });
            if (effects.accountUnlinked) changes.push({ field: "linkedAccount", before: application.cocAccountTag, after: null });
            if (effects.roleChange) changes.push({ field: "applicantRole", before: effects.roleChange.from, after: effects.roleChange.to });
            logAction(c, {
                action: `clan_application.${status}` as const,
                targetType: "clan_application",
                targetId: application.id,
                subjects: [
                    userEntity({ id: effects.userId, discordId: application.discordUserId }, "applicant"),
                    entity("coc_account", application.cocAccountTag, "account"),
                ],
                changes: previousStatus === status ? [] : changes,
                onlyIfChanged: true,
            });
            return c.json({ success: true, data: { application } });
        } catch (error) {
            if (error instanceof MissingDiscordAccountError) {
                return c.json({ success: false, error: "Applicant's Discord account is no longer linked. They must re-link before approval." }, 400);
            }
            if (error instanceof AccountLinkedElsewhereError) {
                return c.json({ success: false, error: "This account is already linked to another member. Unlink it there first." }, 409);
            }
            Sentry.captureException(error);
            return c.json({ success: false, error: "Failed to update application" }, 500);
        }
    },
);

const clearAcceptedJoinApplicationsData = z4.object({ deleted: z4.number() });
app.delete(
    "/join-applications/accepted",
    hasAccessAuthMiddleware(isAdmin),
    describeRoute({
        operationId: "clearAcceptedJoinApplications",
        role: "Admin",
        description: "Deletes every accepted clan join application. Cannot be undone.",
        tags: ["admin"],
        responses: {
            200: {
                description: "Number of deleted applications.",
                content: { "application/json": { schema: resolver(SuccessResponseSchema(clearAcceptedJoinApplicationsData)) } },
            },
            401: { description: "Unauthorized.", content: { "application/json": { schema: resolver(ErrorResponseSchema) } } },
            500: { description: "Server error.", content: { "application/json": { schema: resolver(ErrorResponseSchema) } } },
        },
    }),
    async (c) => {
        try {
            const rows = await deleteAcceptedClanApplications();
            const deleted = rows.length;
            logAction(c, {
                action: "clan_application.clear_accepted",
                targetType: "clan_application",
                items: rows.map((r) => ({ entity: entity("coc_account", r.cocAccountTag), owner: userEntity({ discordId: r.discordUserId }) })),
                metadata: { deleted },
                onlyIfChanged: true,
            });
            return c.json({ success: true, data: { deleted } });
        } catch (error) {
            Sentry.captureException(error);
            return c.json({ success: false, error: "Failed to clear accepted applications" }, 500);
        }
    },
);

const deleteJoinApplicationData = z4.object({ application: clanApplicationSchema });
app.delete(
    "/join-applications/:id",
    hasAccessAuthMiddleware(isAdmin),
    describeRoute({
        operationId: "deleteJoinApplication",
        role: "Admin",
        description: "Permanently deletes a single clan join application. Cannot be undone.",
        tags: ["admin"],
        responses: {
            200: {
                description: "Deleted application.",
                content: { "application/json": { schema: resolver(SuccessResponseSchema(deleteJoinApplicationData)) } },
            },
            401: { description: "Unauthorized.", content: { "application/json": { schema: resolver(ErrorResponseSchema) } } },
            404: { description: "Not found.", content: { "application/json": { schema: resolver(ErrorResponseSchema) } } },
            500: { description: "Server error.", content: { "application/json": { schema: resolver(ErrorResponseSchema) } } },
        },
    }),
    zValidator("param", updateJoinApplicationPathSchema),
    async (c) => {
        try {
            const { id } = c.req.valid("param");
            const application = await deleteClanApplication(id);
            if (!application) return c.json({ success: false, error: "Application not found" }, 404);
            logAction(c, {
                action: "clan_application.delete",
                targetType: "clan_application",
                targetId: application.id,
                subjects: [
                    userEntity({ discordId: application.discordUserId }, "applicant"),
                    entity("coc_account", application.cocAccountTag, "account"),
                ],
                changes: diffFields(application, null, ["cocAccountTag", "status", "createdAt"]),
            });
            return c.json({ success: true, data: { application } });
        } catch (error) {
            Sentry.captureException(error);
            return c.json({ success: false, error: "Failed to delete application" }, 500);
        }
    },
);

const cwlApplicationSchema = z4.object({
    id: z4.number(),
    discordUserId: z4.string(),
    discordUsername: z4.string(),
    cocAccountName: z4.string(),
    cocAccountTag: z4.string(),
    cocAccountClan: z4.string().nullable(),
    cocAccountWeight: z4.number(),
    isExternal: z4.boolean(),
    image: z4.string().nullable(),
    seasonId: z4.number(),
    seasonName: z4.string().nullable(),
    month: z4.string().nullable(),
    year: z4.number().nullable(),
    preferenceNum: z4.number(),
    appliedAt: z4.date(),
    assignedTo: z4.string().nullable(),
});

const getCwlApplicationsQuerySchema = z4.object({
    seasonId: rowId.optional(),
    assignedTo: z4.string().optional(),
    unassigned: z4.stringbool().optional(),
    limit: z4.coerce.number().int().min(1).optional(),
    offset: z4.coerce.number().int().min(0).optional(),
});
const accountClanSchema = { clanName: z4.string().nullable(), clanBadge: z4.string().nullable() };
const cwlApplicationWithAccountSchema = cwlApplicationSchema.extend({
    cocAccountId: z4.number(),
    ownerRole: z4.string().nullable(),
    townHall: z4.number(),
    ...accountClanSchema,
});
const getCwlApplicationsData = z4.object({
    applications: z4.array(cwlApplicationWithAccountSchema),
    total: z4.number(),
    seasonId: z4.number().nullable(),
});
app.get(
    "/cwl-applications",
    hasAccessAuthMiddleware(isAdmin),
    describeRoute({
        operationId: "getCwlApplications",
        role: "Admin",
        description: "Lists CWL applications for a season (defaults to the current season). Filter by seasonId/assignedTo or unassigned=true.",
        tags: ["admin"],
        responses: {
            200: {
                description: "Applications.",
                content: { "application/json": { schema: resolver(SuccessResponseSchema(getCwlApplicationsData)) } },
            },
            401: { description: "Unauthorized.", content: { "application/json": { schema: resolver(ErrorResponseSchema) } } },
            500: { description: "Server error.", content: { "application/json": { schema: resolver(ErrorResponseSchema) } } },
        },
    }),
    zValidator("query", getCwlApplicationsQuerySchema),
    async (c) => {
        try {
            const { seasonId, assignedTo, unassigned, limit, offset } = c.req.valid("query");
            const result = await getAllCwlApplications({
                seasonId,
                assignedTo: unassigned ? null : assignedTo,
                limit,
                offset,
            });
            return c.json({ success: true, data: result });
        } catch (error) {
            Sentry.captureException(error);
            return c.json({ success: false, error: "Failed to fetch CWL applications" }, 500);
        }
    },
);

const createCwlApplicationBodySchema = z4.object({
    userId: z4.string().min(1, "userId is required"),
    tag: z4.string().min(1, "Account tag is required").max(20).regex(/^#/, "Account tag must start with #"),
    preferenceNum: z4.coerce.number().int().min(1).max(99).default(1),
    seasonId: rowId.optional(),
});
const createCwlApplicationData = z4.object({
    application: z4.object({
        id: z4.number(),
        cocAccountTag: z4.string(),
        cocAccountName: z4.string(),
        cocAccountClan: z4.string().nullable(),
        preferenceNum: z4.number(),
        seasonId: z4.number(),
        appliedAt: z4.date(),
        assignedTo: z4.string().nullable(),
    }),
});
app.post(
    "/cwl-applications",
    hasAccessAuthMiddleware(isAdmin),
    describeRoute({
        operationId: "createCwlApplication",
        role: "Admin",
        description:
            "Manually registers a CWL application for a user (latecomers after signups close). The Discord account and Clash of Clans account must already be linked. Defaults to the current season.",
        tags: ["admin"],
        responses: {
            200: {
                description: "Created application.",
                content: { "application/json": { schema: resolver(SuccessResponseSchema(createCwlApplicationData)) } },
            },
            400: { description: "Bad request.", content: { "application/json": { schema: resolver(ErrorResponseSchema) } } },
            401: { description: "Unauthorized.", content: { "application/json": { schema: resolver(ErrorResponseSchema) } } },
            404: { description: "Not found.", content: { "application/json": { schema: resolver(ErrorResponseSchema) } } },
            409: { description: "Duplicate application.", content: { "application/json": { schema: resolver(ErrorResponseSchema) } } },
            500: { description: "Server error.", content: { "application/json": { schema: resolver(ErrorResponseSchema) } } },
        },
    }),
    zValidator("json", createCwlApplicationBodySchema),
    async (c) => {
        try {
            const { userId, tag, preferenceNum, seasonId: bodySeasonId } = c.req.valid("json");

            let seasonId = bodySeasonId;
            if (seasonId === undefined) {
                const settings = await getSettings();
                seasonId = settings?.currentCwlSeasonId ?? undefined;
            }
            if (seasonId === undefined) return c.json({ success: false, error: "No active CWL season is set." }, 400);

            const accounts = await getCocAccountsForUser(userId);
            const matched = findAccount(accounts, tag);
            if (!matched) return c.json({ success: false, error: "This account is not linked to the selected user." }, 400);

            const discordUsername = await getUserNameById(userId);
            if (!discordUsername) return c.json({ success: false, error: "Selected user not found." }, 404);

            let playerData;
            try {
                playerData = await cocClient.getPlayer(tag);
            } catch (error) {
                reportCocError(error);
                return c.json({ success: false, error: "Invalid account tag or failed to fetch player data." }, 400);
            }

            const application = await addCwlApplication({
                discordUserId: matched.discordUserId,
                discordUsername,
                cocAccountName: playerData.name,
                cocAccountTag: matched.cocAccountTag,
                // Stored as a tag, like member applications. `currentClan` is a name from imports.
                cocAccountClan: matched.isExternal ? null : (playerData.clan?.tag ?? (await resolveFamilyClanTag(matched.currentClan))),
                preferenceNum,
                seasonId,
            });
            logAction(c, {
                action: "cwl_application.create",
                targetType: "cwl_application",
                targetId: application.id,
                subjects: [
                    userEntity({ id: userId }, "applicant"),
                    entity("coc_account", matched.cocAccountTag, "account"),
                    entity("cwl_season", seasonId, "season"),
                ],
                changes: diffFields(null, application, ["preferenceNum", "cocAccountClan"], { cocAccountClan: (v) => ref("clan", v as string) }),
                metadata: { manual: true },
            });
            return c.json({ success: true, data: { application } });
        } catch (error) {
            const { constraint, code } = getDbErrorMessage(error);
            if (code === "23505") {
                const errorMessage =
                    constraint === "cwl_table_accountTag_season_unique"
                        ? "This account already has a CWL application this season."
                        : "This preference number is already in use for this account or user this season.";
                return c.json({ success: false, error: errorMessage }, 409);
            }
            Sentry.captureException(error);
            return c.json({ success: false, error: "Failed to create CWL application" }, 500);
        }
    },
);

const assignCwlApplicationPathSchema = z4.object({
    id: rowId,
});
const assignCwlApplicationBodySchema = z4.object({
    clanTag: z4.string().nullable(),
});
const assignCwlApplicationData = z4.object({
    application: cwlApplicationSchema,
});
app.put(
    "/cwl-applications/:id/assign",
    hasAccessAuthMiddleware(isAdmin),
    describeRoute({
        operationId: "assignCwlApplication",
        role: "Admin",
        description: "Assigns (or unassigns when clanTag is null) a CWL application to a CWL clan.",
        tags: ["admin"],
        responses: {
            200: {
                description: "Updated application.",
                content: { "application/json": { schema: resolver(SuccessResponseSchema(assignCwlApplicationData)) } },
            },
            400: { description: "Bad request.", content: { "application/json": { schema: resolver(ErrorResponseSchema) } } },
            401: { description: "Unauthorized.", content: { "application/json": { schema: resolver(ErrorResponseSchema) } } },
            404: { description: "Not found.", content: { "application/json": { schema: resolver(ErrorResponseSchema) } } },
            500: { description: "Server error.", content: { "application/json": { schema: resolver(ErrorResponseSchema) } } },
        },
    }),
    zValidator("param", assignCwlApplicationPathSchema),
    zValidator("json", assignCwlApplicationBodySchema),
    async (c) => {
        try {
            const { id } = c.req.valid("param");
            const { clanTag } = c.req.valid("json");
            const result = await assignCwlApplication(id, clanTag);
            if (!result) return c.json({ success: false, error: "Application not found" }, 404);
            const { application, previousAssignedTo } = result;
            logAction(c, {
                action: clanTag ? "cwl_application.assign" : "cwl_application.unassign",
                targetType: "cwl_application",
                targetId: application.id,
                subjects: [
                    userEntity({ discordId: application.discordUserId }, "applicant"),
                    entity("coc_account", application.cocAccountTag, "account"),
                    entity("cwl_season", application.seasonId, "season"),
                ],
                changes: diffFields({ assignedTo: previousAssignedTo }, application, ["assignedTo"], {
                    assignedTo: (v) => ref("cwl_clan", v as string),
                }),
                onlyIfChanged: true,
            });
            return c.json({ success: true, data: { application } });
        } catch (error) {
            const { code } = getDbErrorMessage(error);
            if (code === "23503") return c.json({ success: false, error: "CWL clan with this tag does not exist." }, 400);
            Sentry.captureException(error);
            return c.json({ success: false, error: "Failed to assign CWL application" }, 500);
        }
    },
);

const bulkAssignCwlBodySchema = z4.object({
    ids: z4.array(z4.number().int().min(1).max(2147483647)).min(1).max(10000),
    clanTag: z4.string().nullable(),
});
const bulkAssignCwlData = z4.object({
    count: z4.number(),
    assignedTo: z4.string().nullable(),
});
app.post(
    "/cwl-applications/assign-bulk",
    hasAccessAuthMiddleware(isAdmin),
    describeRoute({
        operationId: "assignCwlApplicationsBulk",
        role: "Admin",
        description: "Assigns (or unassigns when clanTag is null) many CWL applications to a CWL clan in one request.",
        tags: ["admin"],
        responses: {
            200: {
                description: "Number of applications updated.",
                content: { "application/json": { schema: resolver(SuccessResponseSchema(bulkAssignCwlData)) } },
            },
            400: { description: "Bad request.", content: { "application/json": { schema: resolver(ErrorResponseSchema) } } },
            401: { description: "Unauthorized.", content: { "application/json": { schema: resolver(ErrorResponseSchema) } } },
            500: { description: "Server error.", content: { "application/json": { schema: resolver(ErrorResponseSchema) } } },
        },
    }),
    zValidator("json", bulkAssignCwlBodySchema),
    async (c) => {
        try {
            const { ids, clanTag } = c.req.valid("json");
            const result = await assignCwlApplicationsBulk(ids, clanTag);
            const toClan = (v: unknown) => ref("cwl_clan", v as string);
            logAction(c, {
                action: clanTag ? "cwl_application.bulk_assign" : "cwl_application.bulk_unassign",
                targetType: "cwl_application",
                subjects: clanTag ? [entity("cwl_clan", clanTag, "assigned clan")] : [],
                items: result.rows
                    .filter((r) => r.assignedTo !== clanTag)
                    .map((r) => ({
                        entity: entity("coc_account", r.cocAccountTag),
                        owner: userEntity({ discordId: r.discordUserId }),
                        changes: diffFields(r, { assignedTo: clanTag }, ["assignedTo"], { assignedTo: toClan }),
                    })),
                metadata: { count: result.count },
                onlyIfChanged: true,
            });
            return c.json({ success: true, data: { count: result.count, assignedTo: clanTag } });
        } catch (error) {
            const { code } = getDbErrorMessage(error);
            if (code === "23503") return c.json({ success: false, error: "CWL clan with this tag does not exist." }, 400);
            Sentry.captureException(error);
            return c.json({ success: false, error: "Failed to assign CWL applications" }, 500);
        }
    },
);

const bulkDeleteCwlBodySchema = z4.object({
    ids: z4.array(z4.number().int().min(1).max(2147483647)).min(1).max(10000),
});
const bulkDeleteCwlData = z4.object({
    count: z4.number(),
});
app.post(
    "/cwl-applications/delete-bulk",
    hasAccessAuthMiddleware(isAdmin),
    describeRoute({
        operationId: "deleteCwlApplicationsBulk",
        role: "Admin",
        description: "Permanently deletes many CWL applications in one request. Cannot be undone.",
        tags: ["admin"],
        responses: {
            200: {
                description: "Number of applications deleted.",
                content: { "application/json": { schema: resolver(SuccessResponseSchema(bulkDeleteCwlData)) } },
            },
            401: { description: "Unauthorized.", content: { "application/json": { schema: resolver(ErrorResponseSchema) } } },
            500: { description: "Server error.", content: { "application/json": { schema: resolver(ErrorResponseSchema) } } },
        },
    }),
    zValidator("json", bulkDeleteCwlBodySchema),
    async (c) => {
        try {
            const { ids } = c.req.valid("json");
            const result = await deleteCwlApplicationsBulk(ids);
            const seasonIds = [...new Set(result.rows.map((r) => r.seasonId))];
            logAction(c, {
                action: "cwl_application.bulk_delete",
                targetType: "cwl_application",
                subjects: seasonIds.map((sid) => entity("cwl_season", sid, "season")),
                items: result.rows.map((r) => ({
                    entity: entity("coc_account", r.cocAccountTag),
                    owner: userEntity({ discordId: r.discordUserId }),
                    changes: diffFields(r, null, ["preferenceNum", "assignedTo"], { assignedTo: (v) => ref("cwl_clan", v as string) }),
                })),
                metadata: { count: result.count },
                onlyIfChanged: true,
            });
            return c.json({ success: true, data: { count: result.count } });
        } catch (error) {
            Sentry.captureException(error);
            return c.json({ success: false, error: "Failed to delete CWL applications" }, 500);
        }
    },
);

const bonusRowSchema = z4.object({
    id: z4.number(),
    cocAccountId: z4.number(),
    seasonId: z4.number(),
    discordUserId: z4.string(),
    discordUsername: z4.string(),
    image: z4.string().nullable(),
    cocAccountName: z4.string(),
    cocAccountTag: z4.string(),
    cocAccountClan: z4.string().nullable(),
    ...accountClanSchema,
    preferenceNum: z4.number(),
    assignedTo: z4.string().nullable(),
    isExternal: z4.boolean(),
    warWeight: z4.number(),
    currentClan: z4.string().nullable(),
    townHall: z4.number(),
    totalDonated: z4.number(),
    totalReceived: z4.number(),
    clanGames: z4.number(),
    capitalGoldLooted: z4.number(),
    capitalGoldContributed: z4.number(),
    activityScore: z4.number(),
    ownerName: z4.string().nullable(),
    ownerImage: z4.string().nullable(),
    ownerRole: z4.string().nullable(),
    strikes: z4.number(),
});
const getBonusDataQuerySchema = z4.object({
    seasonId: rowId.optional(),
});
const getBonusDataResponse = z4.object({
    rows: z4.array(bonusRowSchema),
    total: z4.number(),
    seasonId: z4.number().nullable(),
});
app.get(
    "/bonus",
    hasAccessAuthMiddleware(isAdmin),
    describeRoute({
        operationId: "getBonusData",
        role: "Admin",
        description:
            "Lists a season's CWL applicants joined with their linked account's stats (war weight, town hall, donations, capital gold, clan games, activity). Defaults to the current season.",
        tags: ["admin"],
        responses: {
            200: {
                description: "Bonus rows.",
                content: { "application/json": { schema: resolver(SuccessResponseSchema(getBonusDataResponse)) } },
            },
            401: { description: "Unauthorized.", content: { "application/json": { schema: resolver(ErrorResponseSchema) } } },
            500: { description: "Server error.", content: { "application/json": { schema: resolver(ErrorResponseSchema) } } },
        },
    }),
    zValidator("query", getBonusDataQuerySchema),
    async (c) => {
        try {
            const { seasonId } = c.req.valid("query");
            const result = await getBonusData(seasonId);
            return c.json({ success: true, data: result });
        } catch (error) {
            Sentry.captureException(error);
            return c.json({ success: false, error: "Failed to fetch bonus data" }, 500);
        }
    },
);

const cwlSeasonSchema = z4.object({
    id: z4.number(),
    name: z4.string(),
    month: z4.string(),
    year: z4.number(),
    createdAt: z4.date().nullable(),
});
const getCwlSeasonsData = z4.object({
    seasons: z4.array(cwlSeasonSchema.extend({ applications: z4.number(), bonuses: z4.number() })),
});
app.get(
    "/cwl-seasons",
    hasAccessAuthMiddleware(isAdmin),
    describeRoute({
        operationId: "getCwlSeasons",
        role: "Admin",
        description: "Lists all CWL seasons (newest first) with how many applications and bonuses each has.",
        tags: ["admin"],
        responses: {
            200: { description: "Seasons.", content: { "application/json": { schema: resolver(SuccessResponseSchema(getCwlSeasonsData)) } } },
            401: { description: "Unauthorized.", content: { "application/json": { schema: resolver(ErrorResponseSchema) } } },
            500: { description: "Server error.", content: { "application/json": { schema: resolver(ErrorResponseSchema) } } },
        },
    }),
    async (c) => {
        try {
            const result = await getCwlSeasonsWithCounts();
            return c.json({ success: true, data: result });
        } catch (error) {
            Sentry.captureException(error);
            return c.json({ success: false, error: "Failed to fetch CWL seasons" }, 500);
        }
    },
);

const createCwlSeasonBodySchema = z4.object({
    name: z4.string().min(1),
    month: z4.string().min(1),
    year: z4.number().int(),
});
const createCwlSeasonData = z4.object({ season: cwlSeasonSchema });
app.post(
    "/cwl-seasons",
    hasAccessAuthMiddleware(isAdmin),
    describeRoute({
        operationId: "createCwlSeason",
        role: "Admin",
        description: "Creates a new CWL season.",
        tags: ["admin"],
        responses: {
            200: {
                description: "Created season.",
                content: { "application/json": { schema: resolver(SuccessResponseSchema(createCwlSeasonData)) } },
            },
            401: { description: "Unauthorized.", content: { "application/json": { schema: resolver(ErrorResponseSchema) } } },
            500: { description: "Server error.", content: { "application/json": { schema: resolver(ErrorResponseSchema) } } },
        },
    }),
    zValidator("json", createCwlSeasonBodySchema),
    async (c) => {
        try {
            const season = await createCwlSeason(c.req.valid("json"));
            logAction(c, {
                action: "cwl_season.create",
                targetType: "cwl_season",
                targetId: season.id,
                subjects: [entity("cwl_season", season.id, "target")],
                changes: diffFields(null, season, ["name", "month", "year"]),
            });
            return c.json({ success: true, data: { season } });
        } catch (error) {
            if (error instanceof DuplicateSeasonNameError) return c.json({ success: false, error: error.message }, 409);
            Sentry.captureException(error);
            return c.json({ success: false, error: "Failed to create CWL season" }, 500);
        }
    },
);

const cwlSeasonPathSchema = z4.object({ id: rowId });
app.delete(
    "/cwl-seasons/:id",
    hasAccessAuthMiddleware(isAdmin),
    describeRoute({
        operationId: "deleteCwlSeason",
        role: "Admin",
        description: "Deletes a CWL season; cascades to its applications and bonuses.",
        tags: ["admin"],
        responses: {
            200: {
                description: "Deleted season.",
                content: { "application/json": { schema: resolver(SuccessResponseSchema(z4.object({ id: z4.number() }))) } },
            },
            401: { description: "Unauthorized.", content: { "application/json": { schema: resolver(ErrorResponseSchema) } } },
            404: { description: "Not found.", content: { "application/json": { schema: resolver(ErrorResponseSchema) } } },
            500: { description: "Server error.", content: { "application/json": { schema: resolver(ErrorResponseSchema) } } },
        },
    }),
    zValidator("param", cwlSeasonPathSchema),
    async (c) => {
        try {
            const { id } = c.req.valid("param");
            const season = await deleteCwlSeason(id);
            if (!season) return c.json({ success: false, error: "Season not found." }, 404);
            await invalidateSettingsCache();
            logAction(c, {
                action: "cwl_season.delete",
                targetType: "cwl_season",
                targetId: id,
                subjects: [entity("cwl_season", id, "target")],
                changes: diffFields(season, null, ["name", "month", "year"]),
            });
            return c.json({ success: true, data: { id } });
        } catch (error) {
            Sentry.captureException(error);
            return c.json({ success: false, error: "Failed to delete CWL season" }, 500);
        }
    },
);

const renameCwlSeasonBodySchema = z4.object({ name: z4.string().min(1) });
app.patch(
    "/cwl-seasons/:id",
    hasAccessAuthMiddleware(isAdmin),
    describeRoute({
        operationId: "renameCwlSeason",
        role: "Admin",
        description: "Renames a CWL season.",
        tags: ["admin"],
        responses: {
            200: {
                description: "Updated season.",
                content: { "application/json": { schema: resolver(SuccessResponseSchema(createCwlSeasonData)) } },
            },
            401: { description: "Unauthorized.", content: { "application/json": { schema: resolver(ErrorResponseSchema) } } },
            404: { description: "Not found.", content: { "application/json": { schema: resolver(ErrorResponseSchema) } } },
            409: { description: "Name already in use.", content: { "application/json": { schema: resolver(ErrorResponseSchema) } } },
            500: { description: "Server error.", content: { "application/json": { schema: resolver(ErrorResponseSchema) } } },
        },
    }),
    zValidator("param", cwlSeasonPathSchema),
    zValidator("json", renameCwlSeasonBodySchema),
    async (c) => {
        try {
            const { id } = c.req.valid("param");
            const { name } = c.req.valid("json");
            const updated = await renameCwlSeason(id, name);
            if (!updated) return c.json({ success: false, error: "Season not found." }, 404);
            const { season, previousName } = updated;
            logAction(c, {
                action: "cwl_season.rename",
                targetType: "cwl_season",
                targetId: id,
                subjects: [entity("cwl_season", id, "target")],
                changes: diffFields({ name: previousName }, { name }, ["name"]),
                onlyIfChanged: true,
            });
            return c.json({ success: true, data: { season } });
        } catch (error) {
            if (error instanceof DuplicateSeasonNameError) return c.json({ success: false, error: error.message }, 409);
            Sentry.captureException(error);
            return c.json({ success: false, error: "Failed to rename CWL season" }, 500);
        }
    },
);

const getBonusLedgerResponse = z4.object({
    bonuses: z4.array(z4.object({ discordUserId: z4.string(), seasonId: z4.number(), cocAccountTag: z4.string().nullable() })),
});
app.get(
    "/bonus-ledger",
    hasAccessAuthMiddleware(isAdmin),
    describeRoute({
        operationId: "getBonusLedger",
        role: "Admin",
        description: "Lists every awarded bonus (one row per user per season).",
        tags: ["admin"],
        responses: {
            200: {
                description: "Bonus ledger.",
                content: { "application/json": { schema: resolver(SuccessResponseSchema(getBonusLedgerResponse)) } },
            },
            401: { description: "Unauthorized.", content: { "application/json": { schema: resolver(ErrorResponseSchema) } } },
            500: { description: "Server error.", content: { "application/json": { schema: resolver(ErrorResponseSchema) } } },
        },
    }),
    async (c) => {
        try {
            const result = await getBonusLedger();
            return c.json({ success: true, data: result });
        } catch (error) {
            Sentry.captureException(error);
            return c.json({ success: false, error: "Failed to fetch bonus ledger" }, 500);
        }
    },
);

const bonusData = z4.object({
    bonus: z4.object({ discordUserId: z4.string(), seasonId: z4.number(), cocAccountTag: z4.string().nullable() }).nullable(),
});
const setBonusBodySchema = z4.object({
    discordUserId: z4.string().min(1),
    seasonId: z4.number().int().min(1).max(2147483647),
    cocAccountTag: z4.string().min(1).nullable(),
    selected: z4.boolean(),
});
app.put(
    "/bonus",
    hasAccessAuthMiddleware(isAdmin),
    describeRoute({
        operationId: "setUserSeasonBonus",
        role: "Admin",
        description: "Awards or removes a user's bonus for a season.",
        tags: ["admin"],
        responses: {
            200: { description: "Updated bonus.", content: { "application/json": { schema: resolver(SuccessResponseSchema(bonusData)) } } },
            400: { description: "Bad request.", content: { "application/json": { schema: resolver(ErrorResponseSchema) } } },
            401: { description: "Unauthorized.", content: { "application/json": { schema: resolver(ErrorResponseSchema) } } },
            500: { description: "Server error.", content: { "application/json": { schema: resolver(ErrorResponseSchema) } } },
        },
    }),
    zValidator("json", setBonusBodySchema),
    async (c) => {
        try {
            const { discordUserId, seasonId, cocAccountTag, selected } = c.req.valid("json");
            const { bonus, previous } = await setUserSeasonBonus({ discordUserId, seasonId, cocAccountTag, selected });
            logAction(c, {
                action: selected ? "cwl_bonus.tick" : "cwl_bonus.untick",
                targetType: "cwl_bonus",
                targetId: discordUserId,
                subjects: [
                    userEntity({ discordId: discordUserId }, "member"),
                    ...(cocAccountTag ? [entity("coc_account", cocAccountTag, "account")] : []),
                    entity("cwl_season", seasonId, "season"),
                ],
                changes: diffFields(
                    { awarded: !!previous, cocAccountTag: previous?.cocAccountTag ?? null },
                    { awarded: selected, cocAccountTag: selected ? cocAccountTag : null },
                    ["awarded", "cocAccountTag"],
                ),
                onlyIfChanged: true,
            });
            return c.json({ success: true, data: { bonus } });
        } catch (error) {
            const { code } = getDbErrorMessage(error);
            if (code === "23503") return c.json({ success: false, error: "Unknown user, account, or season." }, 400);
            Sentry.captureException(error);
            return c.json({ success: false, error: "Failed to update bonus" }, 500);
        }
    },
);

const cwlAttackDetailSchema = z4.object({
    round: z4.number(),
    stars: z4.number(),
    destruction: z4.number(),
    position: z4.number(),
    defenderName: z4.string(),
    defenderTh: z4.number(),
    defenderPosition: z4.number(),
    firstOpenPosition: z4.number().nullable(),
});
const getCwlStatsQuerySchema = z4.object({ seasonId: rowId.optional() });
const getCwlStatsResponse = z4.object({
    stats: z4.array(
        z4.object({
            tag: z4.string(),
            name: z4.string(),
            clanTag: z4.string(),
            attacks: z4.number(),
            stars: z4.number(),
            rounds: z4.array(z4.number()),
            details: z4.array(cwlAttackDetailSchema),
        }),
    ),
    clans: z4.array(
        z4.object({
            tag: z4.string(),
            endedRounds: z4.array(z4.number()),
            wins: z4.number(),
            losses: z4.number(),
            ties: z4.number(),
        }),
    ),
});
app.get(
    "/cwl-stats",
    hasAccessAuthMiddleware(isAdmin),
    describeRoute({
        operationId: "getCwlStats",
        role: "Admin",
        description:
            "Live-fetches the current CWL from the CoC API for the season's assigned clans; returns per-player attacks used (of 7), stars with a per-attack breakdown and the ended rounds they were in the lineup for, plus each clan's war record.",
        tags: ["admin"],
        responses: {
            200: { description: "CWL stats.", content: { "application/json": { schema: resolver(SuccessResponseSchema(getCwlStatsResponse)) } } },
            401: { description: "Unauthorized.", content: { "application/json": { schema: resolver(ErrorResponseSchema) } } },
            500: { description: "Server error.", content: { "application/json": { schema: resolver(ErrorResponseSchema) } } },
        },
    }),
    zValidator("query", getCwlStatsQuerySchema),
    async (c) => {
        try {
            const { seasonId } = c.req.valid("query");
            const result = await getCwlStats(seasonId);
            return c.json({ success: true, data: result });
        } catch (error) {
            Sentry.captureException(error);
            return c.json({ success: false, error: "Failed to fetch CWL stats" }, 500);
        }
    },
);

const settingsSchema = z4.object({
    id: z4.number(),
    applicationsEnabled: z4.boolean(),
    cwlEnabled: z4.boolean(),
    siteMaintenanceMode: z4.boolean(),
    rulesContent: z4.string().nullable(),
    privacyContent: z4.string().nullable(),
    guildId: z4.string().nullable(),
    currentCwlSeasonId: z4.number().nullable(),
    updatedAt: z4.date().nullable(),
});

const getSettingsData = z4.object({
    settings: settingsSchema.nullable(),
});
app.get(
    "/settings",
    hasAccessAuthMiddleware(isAdmin),
    describeRoute({
        operationId: "getAdminSettings",
        role: "Admin",
        description: "Fetches the current site settings.",
        tags: ["admin"],
        responses: {
            200: {
                description: "Settings.",
                content: { "application/json": { schema: resolver(SuccessResponseSchema(getSettingsData)) } },
            },
            401: { description: "Unauthorized.", content: { "application/json": { schema: resolver(ErrorResponseSchema) } } },
            500: { description: "Server error.", content: { "application/json": { schema: resolver(ErrorResponseSchema) } } },
        },
    }),
    async (c) => {
        try {
            c.header("Cache-Control", "no-cache, no-store, must-revalidate");
            const settings = await getSettings();
            return c.json({ success: true, data: { settings } });
        } catch (error) {
            Sentry.captureException(error);
            return c.json({ success: false, error: "Failed to fetch settings" }, 500);
        }
    },
);

const updateSettingsBodySchema = z4.object({
    applicationsEnabled: z4.boolean().optional(),
    cwlEnabled: z4.boolean().optional(),
    siteMaintenanceMode: z4.boolean().optional(),
    guildId: z4
        .string()
        .regex(/^\d{17,20}$/, "Must be a Discord server ID")
        .nullable()
        .optional(),
    currentCwlSeasonId: z4.number().int().min(1).max(2147483647).nullable().optional(),
});
const updateSettingsData = z4.object({
    settings: settingsSchema,
});
app.put(
    "/settings",
    hasAccessAuthMiddleware(isAdmin),
    describeRoute({
        operationId: "updateAdminSettings",
        role: "Admin",
        description: "Updates site settings.",
        tags: ["admin"],
        responses: {
            200: {
                description: "Updated settings.",
                content: { "application/json": { schema: resolver(SuccessResponseSchema(updateSettingsData)) } },
            },
            400: { description: "Bad request.", content: { "application/json": { schema: resolver(ErrorResponseSchema) } } },
            401: { description: "Unauthorized.", content: { "application/json": { schema: resolver(ErrorResponseSchema) } } },
            500: { description: "Server error.", content: { "application/json": { schema: resolver(ErrorResponseSchema) } } },
            503: { description: "Discord unavailable.", content: { "application/json": { schema: resolver(ErrorResponseSchema) } } },
        },
    }),
    zValidator("json", updateSettingsBodySchema),
    async (c) => {
        try {
            const body = c.req.valid("json");
            if (body.guildId && !(await getBotGuilds()).some((guild) => guild.id === body.guildId)) {
                return c.json({ success: false, error: "The bot isn't in that server." }, 400);
            }
            const { settings, previous } = await updateSettings(body);
            await invalidateSettingsCache();

            const fields = (Object.keys(body) as (keyof typeof body)[]).filter((k) => body[k] !== undefined);
            logAction(c, {
                action: "settings.update",
                targetType: "settings",
                targetId: settings.id,
                changes: diffFields(previous, settings, fields, { currentCwlSeasonId: (v) => ref("cwl_season", v as number) }),
                onlyIfChanged: true,
            });

            return c.json({ success: true, data: { settings } });
        } catch (error) {
            if (error instanceof DiscordRateLimitError || error instanceof DiscordUnavailableError) {
                return c.json({ success: false, error: error.message }, 503);
            }
            if (getDbErrorMessage(error).code === "23503") return c.json({ success: false, error: "That CWL season doesn't exist." }, 400);
            Sentry.captureException(error);
            return c.json({ success: false, error: "Failed to update settings" }, 500);
        }
    },
);

const getDiscordServersData = z4.object({
    servers: z4.array(
        z4.object({
            id: z4.string(),
            name: z4.string(),
            iconUrl: z4.string().nullable(),
            bannerUrl: z4.string().nullable(),
            members: z4.number().nullable(),
            online: z4.number().nullable(),
        }),
    ),
});
app.get(
    "/settings/discord-servers",
    hasAccessAuthMiddleware(isAdmin),
    describeRoute({
        operationId: "getDiscordServers",
        role: "Admin",
        description: "Lists the Discord servers the bot is in, any of which the site can use.",
        tags: ["admin"],
        responses: {
            200: { description: "Servers.", content: { "application/json": { schema: resolver(SuccessResponseSchema(getDiscordServersData)) } } },
            401: { description: "Unauthorized.", content: { "application/json": { schema: resolver(ErrorResponseSchema) } } },
            503: { description: "Discord unavailable.", content: { "application/json": { schema: resolver(ErrorResponseSchema) } } },
            500: { description: "Server error.", content: { "application/json": { schema: resolver(ErrorResponseSchema) } } },
        },
    }),
    async (c) => {
        try {
            return c.json({ success: true, data: { servers: await getBotGuilds() } });
        } catch (error) {
            if (error instanceof DiscordRateLimitError || error instanceof DiscordUnavailableError) {
                return c.json({ success: false, error: error.message }, 503);
            }
            Sentry.captureException(error);
            return c.json({ success: false, error: "Failed to fetch Discord servers" }, 500);
        }
    },
);

const setRulesBodySchema = z4.object({
    rules: z4.string().min(1, "Rules content is required").max(100_000, "Rules content too large"),
});
const setRulesData = z4.object({
    rules: z4.string(),
});
app.put(
    "/rules",
    hasAccessAuthMiddleware(isAdmin),
    describeRoute({
        operationId: "setRules",
        role: "Admin",
        description: "Updates the rules content.",
        tags: ["admin"],
        responses: {
            200: {
                description: "Successful response with the updated rules content.",
                content: {
                    "application/json": {
                        schema: resolver(SuccessResponseSchema(setRulesData)),
                    },
                },
            },
            500: {
                description: "Server error response when updating rules fails.",
                content: {
                    "application/json": {
                        schema: resolver(ErrorResponseSchema),
                    },
                },
            },
        },
    }),
    zValidator("json", setRulesBodySchema),
    async (c) => {
        try {
            const { rules } = c.req.valid("json");
            const { rules: updatedRules, previous } = await setRules(rules);
            await invalidateSettingsCache();
            if (previous !== updatedRules) logAction(c, { action: "rules.update", targetType: "rules", ...textDiff(previous, updatedRules) });
            return c.json({
                success: true,
                data: { rules: updatedRules },
            });
        } catch (error) {
            Sentry.captureException(error);
            return c.json({ success: false, error: "Failed to update rules" }, 500);
        }
    },
);

const setPrivacyBodySchema = z4.object({
    privacy: z4.string().min(1, "Privacy policy content is required").max(100_000, "Privacy policy content too large"),
});
const setPrivacyData = z4.object({
    privacy: z4.string(),
});
app.put(
    "/privacy",
    hasAccessAuthMiddleware(isSuperadmin),
    describeRoute({
        operationId: "setPrivacy",
        role: "Superadmin",
        description: "Updates the privacy policy content.",
        tags: ["admin"],
        responses: {
            200: {
                description: "Successful response with the updated privacy policy content.",
                content: { "application/json": { schema: resolver(SuccessResponseSchema(setPrivacyData)) } },
            },
            401: { description: "Unauthorized.", content: { "application/json": { schema: resolver(ErrorResponseSchema) } } },
            500: { description: "Server error.", content: { "application/json": { schema: resolver(ErrorResponseSchema) } } },
        },
    }),
    zValidator("json", setPrivacyBodySchema),
    async (c) => {
        try {
            const { privacy } = c.req.valid("json");
            const { privacy: updated, previous } = await setPrivacy(privacy);
            await invalidateSettingsCache();
            if (previous !== updated) logAction(c, { action: "privacy.update", targetType: "privacy", ...textDiff(previous, updated) });
            return c.json({ success: true, data: { privacy: updated } });
        } catch (error) {
            Sentry.captureException(error);
            return c.json({ success: false, error: "Failed to update the privacy policy" }, 500);
        }
    },
);

const cwlPingSettingsSchema = z4.object({
    enabled: z4.boolean(),
    channelId: z4.string().nullable(),
    intervalMinutes: z4.number(),
    lastRunAt: z4.date().nullable(),
    lastRunSummary: z4.string().nullable(),
});
const getCwlPingSettingsData = z4.object({ settings: cwlPingSettingsSchema.nullable() });
app.get(
    "/settings/cwl-ping",
    hasAccessAuthMiddleware(isSuperadmin),
    describeRoute({
        operationId: "getCwlPingSettings",
        role: "Superadmin",
        description: "Fetches the CWL ping job's settings (enabled, channel, interval, last run).",
        tags: ["admin"],
        responses: {
            200: { description: "Settings.", content: { "application/json": { schema: resolver(SuccessResponseSchema(getCwlPingSettingsData)) } } },
            401: { description: "Unauthorized.", content: { "application/json": { schema: resolver(ErrorResponseSchema) } } },
            500: { description: "Server error.", content: { "application/json": { schema: resolver(ErrorResponseSchema) } } },
        },
    }),
    async (c) => {
        try {
            c.header("Cache-Control", "no-cache, no-store, must-revalidate");
            const settings = await getCwlPingSettings();
            return c.json({ success: true, data: { settings } });
        } catch (error) {
            Sentry.captureException(error);
            return c.json({ success: false, error: "Failed to fetch CWL ping settings" }, 500);
        }
    },
);

const guildChannelSchema = z4.object({
    id: z4.string(),
    name: z4.string(),
    category: z4.string().nullable(),
    announcement: z4.boolean(),
});
const getCwlPingChannelsData = z4.object({
    guildId: z4.string(),
    channels: z4.array(guildChannelSchema),
});
app.get(
    "/settings/cwl-ping/channels",
    hasAccessAuthMiddleware(isSuperadmin),
    describeRoute({
        operationId: "getCwlPingChannels",
        role: "Superadmin",
        description: "Lists the guild's text channels the bot can be pointed at.",
        tags: ["admin"],
        responses: {
            200: { description: "Channels.", content: { "application/json": { schema: resolver(SuccessResponseSchema(getCwlPingChannelsData)) } } },
            401: { description: "Unauthorized.", content: { "application/json": { schema: resolver(ErrorResponseSchema) } } },
            503: { description: "Discord unavailable.", content: { "application/json": { schema: resolver(ErrorResponseSchema) } } },
        },
    }),
    async (c) => {
        try {
            return c.json({ success: true, data: await getGuildTextChannels() });
        } catch (error) {
            if (error instanceof DiscordRateLimitError || error instanceof DiscordUnavailableError) {
                return c.json({ success: false, error: error.message }, 503);
            }
            Sentry.captureException(error);
            return c.json({ success: false, error: "Failed to fetch channels" }, 503);
        }
    },
);

const snowflakeSchema = z4.string().regex(/^\d{17,20}$/, "Must be a Discord channel ID");
const updateCwlPingSettingsBodySchema = z4.object({
    enabled: z4.boolean().optional(),
    channelId: snowflakeSchema.nullable().optional(),
    intervalMinutes: z4.number().int().min(1).max(240).optional(),
});
const updateCwlPingSettingsData = z4.object({ settings: cwlPingSettingsSchema });
app.put(
    "/settings/cwl-ping",
    hasAccessAuthMiddleware(isSuperadmin),
    describeRoute({
        operationId: "updateCwlPingSettings",
        role: "Superadmin",
        description: "Updates the CWL ping job's settings.",
        tags: ["admin"],
        responses: {
            200: {
                description: "Updated settings.",
                content: { "application/json": { schema: resolver(SuccessResponseSchema(updateCwlPingSettingsData)) } },
            },
            400: { description: "Bad request.", content: { "application/json": { schema: resolver(ErrorResponseSchema) } } },
            401: { description: "Unauthorized.", content: { "application/json": { schema: resolver(ErrorResponseSchema) } } },
            500: { description: "Server error.", content: { "application/json": { schema: resolver(ErrorResponseSchema) } } },
            503: { description: "Discord unavailable.", content: { "application/json": { schema: resolver(ErrorResponseSchema) } } },
        },
    }),
    zValidator("json", updateCwlPingSettingsBodySchema),
    async (c) => {
        try {
            const body = c.req.valid("json");
            if (body.channelId) {
                const { channels } = await getGuildTextChannels();
                if (!channels.some((ch) => ch.id === body.channelId)) {
                    return c.json({ success: false, error: "That channel isn't a text channel in this server." }, 400);
                }
            }
            const { settings, previous } = await updateCwlPingSettings(body);
            logAction(c, {
                action: "cwl_ping.settings_update",
                targetType: "settings",
                targetId: settings.id,
                changes: diffFields(previous, settings, ["enabled", "channelId", "intervalMinutes"], {
                    channelId: (v) => ref("discord_channel", v as string),
                }),
                onlyIfChanged: true,
            });
            return c.json({ success: true, data: { settings } });
        } catch (error) {
            if (error instanceof DiscordRateLimitError || error instanceof DiscordUnavailableError) {
                return c.json({ success: false, error: error.message }, 503);
            }
            Sentry.captureException(error);
            return c.json({ success: false, error: "Failed to update CWL ping settings" }, 500);
        }
    },
);

const testCwlPingBodySchema = z4.object({ channelId: snowflakeSchema.optional() });
app.post(
    "/settings/cwl-ping/test",
    hasAccessAuthMiddleware(isSuperadmin),
    describeRoute({
        operationId: "testCwlPing",
        role: "Superadmin",
        description: "Has the bot post a test message in the given (or currently saved) CWL ping channel.",
        tags: ["admin"],
        responses: {
            200: { description: "Test message sent.", content: { "application/json": { schema: resolver(SuccessResponseSchema(z4.object({}))) } } },
            400: { description: "No channel to test.", content: { "application/json": { schema: resolver(ErrorResponseSchema) } } },
            401: { description: "Unauthorized.", content: { "application/json": { schema: resolver(ErrorResponseSchema) } } },
            502: { description: "Discord rejected the message.", content: { "application/json": { schema: resolver(ErrorResponseSchema) } } },
        },
    }),
    zValidator("json", testCwlPingBodySchema),
    async (c) => {
        try {
            const { channelId } = c.req.valid("json");
            const target = channelId ?? (await getCwlPingSettings())?.channelId;
            if (!target) return c.json({ success: false, error: "No channel selected." }, 400);

            await sendTestPing(target);
            return c.json({ success: true, data: {} });
        } catch (error) {
            return c.json({ success: false, error: error instanceof Error ? error.message : "Failed to reach Discord" }, 502);
        }
    },
);

const runCwlPingData = z4.object({
    seasonId: z4.number().nullable(),
    clansChecked: z4.number(),
    clansPinged: z4.number(),
    usersPinged: z4.number(),
    clans: z4.array(z4.object({ tag: z4.string(), name: z4.string(), pending: z4.number() })),
    skippedReason: z4.string().optional(),
});
app.get(
    "/settings/cwl-ping/preview",
    hasAccessAuthMiddleware(isSuperadmin),
    describeRoute({
        operationId: "previewCwlPing",
        role: "Superadmin",
        description: "Dry run: lists the clans whose assigned applicants haven't joined yet, without pinging anyone.",
        tags: ["admin"],
        responses: {
            200: { description: "Run summary.", content: { "application/json": { schema: resolver(SuccessResponseSchema(runCwlPingData)) } } },
            401: { description: "Unauthorized.", content: { "application/json": { schema: resolver(ErrorResponseSchema) } } },
        },
    }),
    async (c) => {
        c.header("Cache-Control", "no-cache, no-store, must-revalidate");
        return c.json({ success: true, data: await runCwlPingCheck({ dryRun: true }) });
    },
);

app.post(
    "/settings/cwl-ping/run",
    hasAccessAuthMiddleware(isSuperadmin),
    describeRoute({
        operationId: "runCwlPingNow",
        role: "Superadmin",
        description: "Immediately runs one CWL ping pass, independent of the schedule and the enabled toggle.",
        tags: ["admin"],
        responses: {
            200: { description: "Run summary.", content: { "application/json": { schema: resolver(SuccessResponseSchema(runCwlPingData)) } } },
            401: { description: "Unauthorized.", content: { "application/json": { schema: resolver(ErrorResponseSchema) } } },
        },
    }),
    async (c) => {
        const result = await runCwlPingCheck();
        logAction(c, {
            action: "cwl_ping.manual_run",
            targetType: "settings",
            items: result.clans.map((clan) => ({
                entity: entity("cwl_clan", clan.tag),
                changes: [{ field: "pendingMembers", after: clan.pending }],
            })),
            metadata: {
                clansChecked: result.clansChecked,
                clansPinged: result.clansPinged,
                usersPinged: result.usersPinged,
                ...(result.skippedReason ? { skippedReason: result.skippedReason } : {}),
            },
        });
        return c.json({ success: true, data: result });
    },
);

const clanInfoSchema = z4.object({
    id: z4.number(),
    cocClanCode: z4.string(),
    cocClanName: z4.string().nullable(),
    cocClanLevel: z4.number().nullable(),
    cocClanTag: z4.string(),
    discordClanRoleId: z4.string(),
    discordClanChannelId: z4.string(),
    discordStrikeChannelId: z4.string().nullable(),
    discordMemberRoleId: z4.string(),
    discordElderRoleId: z4.string(),
    discordColeaderRoleId: z4.string(),
    discordLeaderRoleId: z4.string(),
    discordLeaderId: z4.string(),
    attacksRequirement: z4.number(),
    donationsRequirement: z4.number(),
    clangamesRequirement: z4.number(),
});

const getAdminClansData = z4.object({
    clans: z4.array(clanInfoSchema),
});
app.get(
    "/clans",
    hasAccessAuthMiddleware(isAdmin),
    describeRoute({
        operationId: "getAdminClans",
        role: "Admin",
        description: "Lists all JPA clans with full details.",
        tags: ["admin"],
        responses: {
            200: { description: "Clans.", content: { "application/json": { schema: resolver(SuccessResponseSchema(getAdminClansData)) } } },
            401: { description: "Unauthorized.", content: { "application/json": { schema: resolver(ErrorResponseSchema) } } },
            500: { description: "Server error.", content: { "application/json": { schema: resolver(ErrorResponseSchema) } } },
        },
    }),
    async (c) => {
        try {
            const clans = await getAllClans();
            return c.json({ success: true, data: { clans } });
        } catch (error) {
            Sentry.captureException(error);
            return c.json({ success: false, error: "Failed to fetch clans" }, 500);
        }
    },
);

const clanInputSchema = z4.object({
    cocClanCode: z4.string().min(1),
    cocClanName: z4.string().nullable().optional(),
    cocClanLevel: z4.number().int().nullable().optional(),
    cocClanTag: z4.string().min(1).regex(/^#/, 'Invalid string: must start with "#"'),
    discordClanRoleId: z4.string().min(1),
    discordClanChannelId: z4.string().min(1),
    discordStrikeChannelId: z4.string().min(1).nullable().optional(),
    discordMemberRoleId: z4.string().min(1),
    discordElderRoleId: z4.string().min(1),
    discordColeaderRoleId: z4.string().min(1),
    discordLeaderRoleId: z4.string().min(1),
    discordLeaderId: z4.string().min(1),
    attacksRequirement: z4.number().int().min(0),
    donationsRequirement: z4.number().int().min(0),
    clangamesRequirement: z4.number().int().min(0),
});
const upsertClanData = z4.object({
    clan: clanInfoSchema,
});
app.post(
    "/clans",
    hasAccessAuthMiddleware(isAdmin),
    describeRoute({
        operationId: "createAdminClan",
        role: "Admin",
        description: "Creates a new JPA clan.",
        tags: ["admin"],
        responses: {
            200: { description: "Created clan.", content: { "application/json": { schema: resolver(SuccessResponseSchema(upsertClanData)) } } },
            401: { description: "Unauthorized.", content: { "application/json": { schema: resolver(ErrorResponseSchema) } } },
            409: { description: "Duplicate.", content: { "application/json": { schema: resolver(ErrorResponseSchema) } } },
            422: { description: "Invalid Discord IDs.", content: { "application/json": { schema: resolver(ErrorResponseSchema) } } },
            503: { description: "Discord verification unavailable.", content: { "application/json": { schema: resolver(ErrorResponseSchema) } } },
            500: { description: "Server error.", content: { "application/json": { schema: resolver(ErrorResponseSchema) } } },
        },
    }),
    zValidator("json", clanInputSchema),
    async (c) => {
        try {
            const body = c.req.valid("json");
            // Re-verified server-side, so bad IDs can't be stored by bypassing the UI.
            try {
                const invalidMsg = await assertClanDiscordIds(body);
                if (invalidMsg) return c.json({ success: false, error: invalidMsg }, 422);
            } catch (error) {
                if (error instanceof DiscordRateLimitError || error instanceof DiscordUnavailableError) {
                    return c.json({ success: false, error: error.message }, 503);
                }
                throw error;
            }
            const clan = await createClan(body);
            logAction(c, {
                action: "clan.create",
                targetType: "clan",
                targetId: clan.id,
                subjects: [entity("clan", clan.cocClanTag, "target"), userEntity({ discordId: clan.discordLeaderId }, "leader")],
                changes: diffFields(null, clan, CLAN_AUDIT_FIELDS),
            });
            return c.json({ success: true, data: { clan } });
        } catch (error) {
            const { code } = getDbErrorMessage(error);
            if (code === "23505") return c.json({ success: false, error: "A clan with this code or tag already exists." }, 409);
            Sentry.captureException(error);
            return c.json({ success: false, error: "Failed to create clan" }, 500);
        }
    },
);

const CLAN_AUDIT_FIELDS = [
    "cocClanCode",
    "cocClanName",
    "cocClanTag",
    "cocClanLevel",
    "discordClanRoleId",
    "discordClanChannelId",
    "discordStrikeChannelId",
    "discordMemberRoleId",
    "discordElderRoleId",
    "discordColeaderRoleId",
    "discordLeaderRoleId",
    "discordLeaderId",
    "attacksRequirement",
    "donationsRequirement",
    "clangamesRequirement",
] as const;

const clanIdPathSchema = z4.object({ id: rowId });
app.put(
    "/clans/:id",
    hasAccessAuthMiddleware(isAdmin),
    describeRoute({
        operationId: "updateAdminClan",
        role: "Admin",
        description: "Updates a JPA clan.",
        tags: ["admin"],
        responses: {
            200: { description: "Updated clan.", content: { "application/json": { schema: resolver(SuccessResponseSchema(upsertClanData)) } } },
            401: { description: "Unauthorized.", content: { "application/json": { schema: resolver(ErrorResponseSchema) } } },
            404: { description: "Not found.", content: { "application/json": { schema: resolver(ErrorResponseSchema) } } },
            422: { description: "Invalid Discord IDs.", content: { "application/json": { schema: resolver(ErrorResponseSchema) } } },
            503: { description: "Discord verification unavailable.", content: { "application/json": { schema: resolver(ErrorResponseSchema) } } },
            500: { description: "Server error.", content: { "application/json": { schema: resolver(ErrorResponseSchema) } } },
        },
    }),
    zValidator("param", clanIdPathSchema),
    zValidator("json", clanInputSchema.partial()),
    async (c) => {
        try {
            const { id } = c.req.valid("param");
            const body = c.req.valid("json");
            try {
                const invalidMsg = await assertClanDiscordIds(body);
                if (invalidMsg) return c.json({ success: false, error: invalidMsg }, 422);
            } catch (error) {
                if (error instanceof DiscordRateLimitError || error instanceof DiscordUnavailableError) {
                    return c.json({ success: false, error: error.message }, 503);
                }
                throw error;
            }
            const result = await updateClan(id, body);
            if (!result) return c.json({ success: false, error: "Clan not found" }, 404);
            const { clan, before } = result;
            logAction(c, {
                action: "clan.update",
                targetType: "clan",
                targetId: clan.id,
                subjects: [entity("clan", clan.cocClanTag, "target")],
                changes: diffFields(before, clan, CLAN_AUDIT_FIELDS),
                onlyIfChanged: true,
            });
            return c.json({ success: true, data: { clan } });
        } catch (error) {
            if (getDbErrorMessage(error).code === "23505") {
                return c.json({ success: false, error: "A clan with this code or tag already exists." }, 409);
            }
            Sentry.captureException(error);
            return c.json({ success: false, error: "Failed to update clan" }, 500);
        }
    },
);

app.delete(
    "/clans/:id",
    hasAccessAuthMiddleware(isAdmin),
    describeRoute({
        operationId: "deleteAdminClan",
        role: "Admin",
        description: "Deletes a JPA clan.",
        tags: ["admin"],
        responses: {
            200: { description: "Deleted clan.", content: { "application/json": { schema: resolver(SuccessResponseSchema(upsertClanData)) } } },
            401: { description: "Unauthorized.", content: { "application/json": { schema: resolver(ErrorResponseSchema) } } },
            404: { description: "Not found.", content: { "application/json": { schema: resolver(ErrorResponseSchema) } } },
            500: { description: "Server error.", content: { "application/json": { schema: resolver(ErrorResponseSchema) } } },
        },
    }),
    zValidator("param", clanIdPathSchema),
    async (c) => {
        try {
            const { id } = c.req.valid("param");
            const clan = await deleteClan(id);
            if (!clan) return c.json({ success: false, error: "Clan not found" }, 404);
            logAction(c, {
                action: "clan.delete",
                targetType: "clan",
                targetId: clan.id,
                subjects: [entity("clan", clan.cocClanTag, "target")],
                changes: diffFields(clan, null, CLAN_AUDIT_FIELDS),
            });
            return c.json({ success: true, data: { clan } });
        } catch (error) {
            Sentry.captureException(error);
            return c.json({ success: false, error: "Failed to delete clan" }, 500);
        }
    },
);

const getClanDiscordOptionsData = z4.object({
    roles: z4.array(
        z4.object({
            id: z4.string(),
            name: z4.string(),
            color: z4.string().nullable(),
            iconUrl: z4.string().nullable(),
            managed: z4.boolean(),
        }),
    ),
    channels: z4.array(guildChannelSchema),
});
app.get(
    "/clans/discord-options",
    hasAccessAuthMiddleware(isAdmin),
    describeRoute({
        operationId: "getAdminClanDiscordOptions",
        role: "Admin",
        description: "Lists the guild's roles and text channels a clan can be linked to.",
        tags: ["admin"],
        responses: {
            200: {
                description: "Roles and channels, in Discord's own order.",
                content: { "application/json": { schema: resolver(SuccessResponseSchema(getClanDiscordOptionsData)) } },
            },
            401: { description: "Unauthorized.", content: { "application/json": { schema: resolver(ErrorResponseSchema) } } },
            503: { description: "Discord unavailable.", content: { "application/json": { schema: resolver(ErrorResponseSchema) } } },
            500: { description: "Server error.", content: { "application/json": { schema: resolver(ErrorResponseSchema) } } },
        },
    }),
    async (c) => {
        try {
            const [roles, { channels }] = await Promise.all([getGuildRoleOptions(), getGuildTextChannels()]);
            return c.json({ success: true, data: { roles, channels } });
        } catch (error) {
            if (error instanceof DiscordRateLimitError || error instanceof DiscordUnavailableError) {
                return c.json({ success: false, error: error.message }, 503);
            }
            Sentry.captureException(error);
            return c.json({ success: false, error: "Failed to fetch Discord roles and channels" }, 500);
        }
    },
);

const searchClanDiscordMembersQuerySchema = z4.object({ search: z4.string().trim().min(1).max(100) });
const searchClanDiscordMembersData = z4.object({
    members: z4.array(
        z4.object({
            id: z4.string(),
            name: z4.string(),
            username: z4.string(),
            avatarUrl: z4.string(),
            role: z4.enum(ROLES).nullable(),
        }),
    ),
});
app.get(
    "/clans/discord-members",
    hasAccessAuthMiddleware(isAdmin),
    describeRoute({
        operationId: "searchAdminClanDiscordMembers",
        role: "Admin",
        description: "Finds guild members by the start of their username or nickname, or one member by exact Discord ID.",
        tags: ["admin"],
        responses: {
            200: {
                description: "Matching members.",
                content: { "application/json": { schema: resolver(SuccessResponseSchema(searchClanDiscordMembersData)) } },
            },
            401: { description: "Unauthorized.", content: { "application/json": { schema: resolver(ErrorResponseSchema) } } },
            503: { description: "Discord unavailable.", content: { "application/json": { schema: resolver(ErrorResponseSchema) } } },
            500: { description: "Server error.", content: { "application/json": { schema: resolver(ErrorResponseSchema) } } },
        },
    }),
    zValidator("query", searchClanDiscordMembersQuerySchema),
    async (c) => {
        try {
            const found = await searchGuildMembers(c.req.valid("query").search);
            const roles = await getRolesByDiscordIds(found.map((m) => m.id));
            const members = found.map((m) => ({ ...m, role: roles.get(m.id) ?? null }));
            return c.json({ success: true, data: { members } });
        } catch (error) {
            if (error instanceof DiscordRateLimitError || error instanceof DiscordUnavailableError) {
                return c.json({ success: false, error: error.message }, 503);
            }
            Sentry.captureException(error);
            return c.json({ success: false, error: "Failed to search Discord members" }, 500);
        }
    },
);

const verifyClanDiscordSchema = z4.object({
    discordClanRoleId: z4.string().optional(),
    discordMemberRoleId: z4.string().optional(),
    discordElderRoleId: z4.string().optional(),
    discordColeaderRoleId: z4.string().optional(),
    discordLeaderRoleId: z4.string().optional(),
    discordClanChannelId: z4.string().optional(),
    discordStrikeChannelId: z4.string().optional(),
    discordLeaderId: z4.string().optional(),
});
const discordFieldResultSchema = z4.object({
    valid: z4.boolean(),
    name: z4.string().optional(),
    reason: z4.string().optional(),
});
const verifyClanDiscordData = z4.object({
    ok: z4.boolean(),
    results: z4.record(z4.string(), discordFieldResultSchema),
});
app.post(
    "/clans/verify-discord",
    hasAccessAuthMiddleware(isAdmin),
    describeRoute({
        operationId: "verifyAdminClanDiscord",
        role: "Admin",
        description: "Verifies that the provided Discord role/channel/user IDs exist in the configured guild.",
        tags: ["admin"],
        responses: {
            200: {
                description: "Per-field verification result.",
                content: { "application/json": { schema: resolver(SuccessResponseSchema(verifyClanDiscordData)) } },
            },
            401: { description: "Unauthorized.", content: { "application/json": { schema: resolver(ErrorResponseSchema) } } },
            503: { description: "Discord verification unavailable.", content: { "application/json": { schema: resolver(ErrorResponseSchema) } } },
            500: { description: "Server error.", content: { "application/json": { schema: resolver(ErrorResponseSchema) } } },
        },
    }),
    zValidator("json", verifyClanDiscordSchema),
    async (c) => {
        try {
            const result = await verifyClanDiscordIds(c.req.valid("json"));
            return c.json({ success: true, data: result });
        } catch (error) {
            if (error instanceof DiscordRateLimitError || error instanceof DiscordUnavailableError) {
                return c.json({ success: false, error: error.message }, 503);
            }
            Sentry.captureException(error);
            return c.json({ success: false, error: "Failed to verify Discord IDs" }, 500);
        }
    },
);

const cwlClanSchema = z4.object({
    cocClanTag: z4.string(),
    cocClanName: z4.string(),
    cocClanLeague: z4.string(),
    cocClanLeader: z4.string(),
    cocClanBadge: z4.string().nullable(),
});

const getAdminCwlClansData = z4.object({
    seasonName: z4.string().nullable(),
    clans: z4.array(
        cwlClanSchema.extend({
            cocClanLeaderTownHall: z4.number().nullable(),
            leader: z4
                .object({ name: z4.string(), image: z4.string().nullable(), role: z4.string().nullable(), discordId: z4.string().nullable() })
                .nullable(),
            townHalls: z4.array(z4.object({ townHall: z4.number(), count: z4.number() })),
        }),
    ),
});
app.get(
    "/cwl-clans",
    hasAccessAuthMiddleware(isAdmin),
    describeRoute({
        operationId: "getAdminCwlClans",
        role: "Admin",
        description: "Lists all CWL clans with their leader and the Town Halls placed in each this season.",
        tags: ["admin"],
        responses: {
            200: { description: "Clans.", content: { "application/json": { schema: resolver(SuccessResponseSchema(getAdminCwlClansData)) } } },
            401: { description: "Unauthorized.", content: { "application/json": { schema: resolver(ErrorResponseSchema) } } },
            500: { description: "Server error.", content: { "application/json": { schema: resolver(ErrorResponseSchema) } } },
        },
    }),
    async (c) => {
        try {
            return c.json({ success: true, data: await getCwlClanBoard() });
        } catch (error) {
            Sentry.captureException(error);
            return c.json({ success: false, error: "Failed to fetch CWL clans" }, 500);
        }
    },
);

const createCwlClanSchema = z4.object({
    cocClanTag: z4.string().min(1).regex(/^#/, 'Invalid string: must start with "#"'),
});
const upsertCwlClanData = z4.object({
    clan: cwlClanSchema,
});
app.post(
    "/cwl-clans",
    hasAccessAuthMiddleware(isAdmin),
    describeRoute({
        operationId: "createAdminCwlClan",
        role: "Admin",
        description: "Registers a CWL clan from its tag, fetching name, league and leader from the Clash of Clans API.",
        tags: ["admin"],
        responses: {
            200: {
                description: "Created CWL clan.",
                content: { "application/json": { schema: resolver(SuccessResponseSchema(upsertCwlClanData)) } },
            },
            400: { description: "Invalid clan tag.", content: { "application/json": { schema: resolver(ErrorResponseSchema) } } },
            401: { description: "Unauthorized.", content: { "application/json": { schema: resolver(ErrorResponseSchema) } } },
            409: { description: "Duplicate.", content: { "application/json": { schema: resolver(ErrorResponseSchema) } } },
            500: { description: "Server error.", content: { "application/json": { schema: resolver(ErrorResponseSchema) } } },
        },
    }),
    zValidator("json", createCwlClanSchema),
    async (c) => {
        try {
            const { cocClanTag } = c.req.valid("json");

            let data;
            try {
                data = await cocClient.getClan(cocClanTag);
            } catch (error) {
                reportCocError(error);
                return c.json({ success: false, error: "Invalid clan tag or failed to fetch clan data." }, 400);
            }

            const clan = await createCwlClan({ cocClanTag: data.tag, ...cwlClanValues(data) });
            logAction(c, {
                action: "cwl_clan.create",
                targetType: "cwl_clan",
                targetId: clan.cocClanTag,
                subjects: [entity("cwl_clan", clan.cocClanTag, "target")],
                changes: diffFields(null, clan, CWL_CLAN_AUDIT_FIELDS),
            });
            return c.json({ success: true, data: { clan } });
        } catch (error) {
            const { code } = getDbErrorMessage(error);
            if (code === "23505") return c.json({ success: false, error: "A CWL clan with this tag already exists." }, 409);
            Sentry.captureException(error);
            return c.json({ success: false, error: "Failed to create CWL clan" }, 500);
        }
    },
);

const CWL_CLAN_AUDIT_FIELDS = ["cocClanName", "cocClanLeague", "cocClanLeader"] as const;

const cwlClanPathSchema = z4.object({ tag: z4.string().min(1) });
app.delete(
    "/cwl-clans/:tag",
    hasAccessAuthMiddleware(isAdmin),
    describeRoute({
        operationId: "deleteAdminCwlClan",
        role: "Admin",
        description: "Deletes a CWL clan identified by URL-encoded clan tag.",
        tags: ["admin"],
        responses: {
            200: {
                description: "Deleted CWL clan.",
                content: { "application/json": { schema: resolver(SuccessResponseSchema(upsertCwlClanData)) } },
            },
            401: { description: "Unauthorized.", content: { "application/json": { schema: resolver(ErrorResponseSchema) } } },
            404: { description: "Not found.", content: { "application/json": { schema: resolver(ErrorResponseSchema) } } },
            500: { description: "Server error.", content: { "application/json": { schema: resolver(ErrorResponseSchema) } } },
        },
    }),
    zValidator("param", cwlClanPathSchema),
    async (c) => {
        try {
            const { tag } = c.req.valid("param");
            const clan = await deleteCwlClan(tag);
            if (!clan) return c.json({ success: false, error: "CWL clan not found" }, 404);
            logAction(c, {
                action: "cwl_clan.delete",
                targetType: "cwl_clan",
                targetId: clan.cocClanTag,
                subjects: [entity("cwl_clan", clan.cocClanTag, "target")],
                changes: diffFields(clan, null, CWL_CLAN_AUDIT_FIELDS),
            });
            return c.json({ success: true, data: { clan } });
        } catch (error) {
            Sentry.captureException(error);
            return c.json({ success: false, error: "Failed to delete CWL clan" }, 500);
        }
    },
);

const SYNC_CWL_LEAGUES_CONCURRENCY = 10;
const syncCwlLeaguesData = z4.object({
    updated: z4.number(),
    unchanged: z4.number(),
    failed: z4.number(),
    clans: z4.array(cwlClanSchema),
});
app.post(
    "/cwl-clans/sync-leagues",
    hasAccessAuthMiddleware(isAdmin),
    describeRoute({
        operationId: "syncAdminCwlClanLeagues",
        role: "Admin",
        description: "Refreshes every CWL clan's league from the Clash of Clans API.",
        tags: ["admin"],
        responses: {
            200: {
                description: "Sync summary and the refreshed CWL clan list.",
                content: { "application/json": { schema: resolver(SuccessResponseSchema(syncCwlLeaguesData)) } },
            },
            401: { description: "Unauthorized.", content: { "application/json": { schema: resolver(ErrorResponseSchema) } } },
            500: { description: "Server error.", content: { "application/json": { schema: resolver(ErrorResponseSchema) } } },
        },
    }),
    async (c) => {
        try {
            const clans = await getAllCwlClans();
            let updated = 0;
            let unchanged = 0;
            let failed = 0;
            const items: { entity: ReturnType<typeof entity>; changes: AuditChange[] }[] = [];

            for (let i = 0; i < clans.length; i += SYNC_CWL_LEAGUES_CONCURRENCY) {
                const batch = clans.slice(i, i + SYNC_CWL_LEAGUES_CONCURRENCY);
                await Promise.all(
                    batch.map(async (clan) => {
                        try {
                            const data = await cocClient.getClan(clan.cocClanTag);
                            const values = cwlClanValues(data);
                            const changes = diffFields(clan, values, CWL_CLAN_AUDIT_FIELDS);
                            await updateCwlClan(clan.cocClanTag, values);
                            if (!changes.length) {
                                unchanged++;
                                return;
                            }
                            updated++;
                            items.push({ entity: entity("cwl_clan", clan.cocClanTag), changes });
                        } catch (error) {
                            failed++;
                            Sentry.captureException(error);
                        }
                    }),
                );
            }

            if (updated > 0) {
                logAction(c, {
                    action: "cwl_clan.sync_leagues",
                    targetType: "cwl_clan",
                    items,
                    metadata: { updated, unchanged, failed },
                });
            }

            const refreshed = await getAllCwlClans();
            return c.json({ success: true, data: { updated, unchanged, failed, clans: refreshed } });
        } catch (error) {
            Sentry.captureException(error);
            return c.json({ success: false, error: "Failed to sync CWL leagues" }, 500);
        }
    },
);

const auditEntitySchema = z4.object({
    type: z4.enum(AUDIT_ENTITY_TYPES),
    id: z4.string().nullable(),
    discordId: z4.string().nullable().optional(),
    relation: z4.string().optional(),
});
const auditValueSchema = z4.union([
    z4.string(),
    z4.number(),
    z4.boolean(),
    z4.null(),
    z4.array(z4.string()),
    z4.object({ ref: z4.enum(AUDIT_ENTITY_TYPES), id: z4.string() }),
]);
const auditChangeSchema = z4.object({ field: z4.string(), before: auditValueSchema.optional(), after: auditValueSchema.optional() });
const auditLogEntrySchema = z4.object({
    id: z4.number(),
    actorId: z4.string().nullable(),
    action: z4.enum(AUDIT_ACTIONS),
    targetType: z4.enum(AUDIT_TARGET_TYPES).nullable(),
    targetId: z4.string().nullable(),
    subjects: z4.array(auditEntitySchema).nullable(),
    changes: z4.array(auditChangeSchema).nullable(),
    items: z4
        .array(z4.object({ entity: auditEntitySchema, owner: auditEntitySchema.optional(), changes: z4.array(auditChangeSchema).optional() }))
        .nullable(),
    context: z4
        .object({
            requestId: z4.string().nullable(),
            method: z4.string().nullable(),
            path: z4.string().nullable(),
            impersonatorId: z4.string().nullable().optional(),
        })
        .nullable(),
    metadata: z4.record(z4.string(), z4.unknown()).nullable(),
    source: z4.enum(AUDIT_SOURCES),
    apiKeyId: z4.string().nullable(),
    apiKeyName: z4.string().nullable(),
    createdAt: z4.date(),
});
const auditLookupSchema = z4.object({
    users: z4.array(
        z4.object({
            id: z4.string(),
            name: z4.string(),
            image: z4.string().nullable(),
            role: z4.enum(ROLES).nullable(),
            discordId: z4.string().nullable(),
        }),
    ),
    accounts: z4.array(
        z4.object({
            tag: z4.string(),
            name: z4.string().nullable(),
            townHall: z4.number().nullable(),
            ownerDiscordId: z4.string().nullable(),
            linked: z4.boolean(),
        }),
    ),
    clans: z4.array(z4.object({ tag: z4.string(), name: z4.string().nullable(), code: z4.string() })),
    cwlClans: z4.array(z4.object({ tag: z4.string(), name: z4.string(), league: z4.string() })),
    seasons: z4.array(z4.object({ id: z4.number(), name: z4.string() })),
    apiKeys: z4.array(z4.object({ id: z4.string(), name: z4.string().nullable(), start: z4.string().nullable() })),
    channels: z4.array(z4.object({ id: z4.string(), name: z4.string() })),
});

async function withChannelNames({ channelIds, ...lookup }: AuditLookup) {
    if (channelIds.length === 0) return { ...lookup, channels: [] };
    try {
        const { channels } = await getGuildTextChannels();
        const wanted = new Set(channelIds);
        return { ...lookup, channels: channels.filter((ch) => wanted.has(ch.id)).map(({ id, name }) => ({ id, name })) };
    } catch {
        return { ...lookup, channels: [] };
    }
}

const getAuditLogQuerySchema = z4.object({
    actorId: z4.string().optional(),
    involvingUserId: z4.string().optional(),
    action: z4.enum(AUDIT_ACTIONS).optional(),
    targetType: z4.enum(AUDIT_TARGET_TYPES).optional(),
    targetId: z4.string().optional(),
    source: z4.enum(AUDIT_SOURCES).optional(),
    q: z4.string().trim().min(1).max(100).optional(),
    before: z4.coerce.date().optional(),
    after: z4.coerce.date().optional(),
    limit: z4.coerce.number().int().min(1).max(200).default(50),
    offset: z4.coerce.number().int().min(0).default(0),
    olderThan: rowId.optional().meta({ description: "Only entries below this entry id." }),
    newerThan: rowId.optional().meta({ description: "Only the entries right above this entry id." }),
});
const getAuditLogData = z4.object({
    entries: z4.array(auditLogEntrySchema),
    lookup: auditLookupSchema,
    total: z4.number(),
    more: z4.boolean().meta({ description: "Whether another page follows. With `newerThan`, whether there are more above." }),
});
app.get(
    "/audit-log",
    hasAccessAuthMiddleware(isAdmin),
    describeRoute({
        operationId: "getAuditLog",
        role: "Admin",
        description:
            "Lists audit log entries, newest first. Filter by actor, by any user involved (actor, target or subject), action, target, source, date range or a free-text search over names, tags and ids. Entries reference users, accounts, clans and seasons by id; `lookup` carries their live details.",
        tags: ["admin"],
        responses: {
            200: {
                description: "Audit log entries.",
                content: { "application/json": { schema: resolver(SuccessResponseSchema(getAuditLogData)) } },
            },
            401: { description: "Unauthorized.", content: { "application/json": { schema: resolver(ErrorResponseSchema) } } },
            500: { description: "Server error.", content: { "application/json": { schema: resolver(ErrorResponseSchema) } } },
        },
    }),
    zValidator("query", getAuditLogQuerySchema),
    async (c) => {
        try {
            const { lookup, ...result } = await getAuditLog(c.req.valid("query"));
            return c.json({ success: true, data: { ...result, lookup: await withChannelNames(lookup) } });
        } catch (error) {
            Sentry.captureException(error);
            return c.json({ success: false, error: "Failed to fetch audit log" }, 500);
        }
    },
);

const auditLogEntryPathSchema = z4.object({ id: rowId });
const getAuditLogEntryData = z4.object({ entry: auditLogEntrySchema, lookup: auditLookupSchema });
app.get(
    "/audit-log/:id",
    hasAccessAuthMiddleware(isAdmin),
    describeRoute({
        operationId: "getAuditLogEntry",
        role: "Admin",
        description: "Fetches a single audit log entry with live details for everything it references.",
        tags: ["admin"],
        responses: {
            200: {
                description: "Audit log entry.",
                content: { "application/json": { schema: resolver(SuccessResponseSchema(getAuditLogEntryData)) } },
            },
            401: { description: "Unauthorized.", content: { "application/json": { schema: resolver(ErrorResponseSchema) } } },
            404: { description: "Not found.", content: { "application/json": { schema: resolver(ErrorResponseSchema) } } },
            500: { description: "Server error.", content: { "application/json": { schema: resolver(ErrorResponseSchema) } } },
        },
    }),
    zValidator("param", auditLogEntryPathSchema),
    async (c) => {
        try {
            const result = await getAuditLogEntry(c.req.valid("param").id);
            if (!result) return c.json({ success: false, error: "Audit log entry not found" }, 404);
            return c.json({ success: true, data: { entry: result.entry, lookup: await withChannelNames(result.lookup) } });
        } catch (error) {
            Sentry.captureException(error);
            return c.json({ success: false, error: "Failed to fetch audit log entry" }, 500);
        }
    },
);

const getAuditLogAroundData = z4.object({
    entries: z4.array(auditLogEntrySchema),
    lookup: auditLookupSchema,
    total: z4.number(),
    newer: z4.boolean().meta({ description: "Whether there are more entries above these." }),
    older: z4.boolean().meta({ description: "Whether there are more entries below these." }),
});
app.get(
    "/audit-log/:id/around",
    hasAccessAuthMiddleware(isAdmin),
    describeRoute({
        operationId: "getAuditLogAround",
        role: "Admin",
        description: "Fetches an audit log entry with the 25 entries above and below it, newest first.",
        tags: ["admin"],
        responses: {
            200: {
                description: "Audit log entries.",
                content: { "application/json": { schema: resolver(SuccessResponseSchema(getAuditLogAroundData)) } },
            },
            401: { description: "Unauthorized.", content: { "application/json": { schema: resolver(ErrorResponseSchema) } } },
            404: { description: "Not found.", content: { "application/json": { schema: resolver(ErrorResponseSchema) } } },
            500: { description: "Server error.", content: { "application/json": { schema: resolver(ErrorResponseSchema) } } },
        },
    }),
    zValidator("param", auditLogEntryPathSchema),
    async (c) => {
        try {
            const result = await getAuditLogAround(c.req.valid("param").id);
            if (!result) return c.json({ success: false, error: "Audit log entry not found" }, 404);
            return c.json({ success: true, data: { ...result, lookup: await withChannelNames(result.lookup) } });
        } catch (error) {
            Sentry.captureException(error);
            return c.json({ success: false, error: "Failed to fetch audit log entries" }, 500);
        }
    },
);

const cocAccountSchema = z4.object({
    id: z4.number(),
    discordUserId: z4.string(),
    cocAccountTag: z4.string(),
    warWeight: z4.number(),
    isExternal: z4.boolean(),
    name: z4.string().nullable(),
    currentClan: z4.string().nullable(),
    currentClanBadge: z4.string().nullable(),
    townHall: z4.number(),
    totalDonated: z4.number(),
    totalReceived: z4.number(),
    clanGames: z4.number(),
    capitalGoldLooted: z4.number(),
    capitalGoldContributed: z4.number(),
    activityScore: z4.number(),
    ownerUserId: z4.string().nullable(),
    ownerName: z4.string().nullable(),
    ownerImage: z4.string().nullable(),
    ownerRole: z4.string().nullable(),
});

const getCocAccountsQuerySchema = z4.object({
    search: z4.string().optional(),
    tags: z4.string().max(1000).optional().meta({ description: "Only these account tags, separated by commas." }),
    limit: z4.coerce.number().int().min(1).max(200).default(50),
    offset: z4.coerce.number().int().min(0).default(0),
    sortBy: z4.string().optional(),
    sortDir: z4.enum(["asc", "desc"]).optional(),
});
const getCocAccountsData = z4.object({
    accounts: z4.array(cocAccountSchema),
    total: z4.number(),
});
app.get(
    "/coc-accounts",
    hasAccessAuthMiddleware(isAdmin),
    describeRoute({
        operationId: "getAdminCocAccounts",
        role: "Admin",
        description: "Lists all linked Clash of Clans accounts with their war weights. Search by account tag, Discord id, or owner name.",
        tags: ["admin"],
        responses: {
            200: {
                description: "COC accounts.",
                content: { "application/json": { schema: resolver(SuccessResponseSchema(getCocAccountsData)) } },
            },
            401: { description: "Unauthorized.", content: { "application/json": { schema: resolver(ErrorResponseSchema) } } },
            500: { description: "Server error.", content: { "application/json": { schema: resolver(ErrorResponseSchema) } } },
        },
    }),
    zValidator("query", getCocAccountsQuerySchema),
    async (c) => {
        try {
            const { tags, ...query } = c.req.valid("query");
            const result = await getAllCocAccounts({ ...query, tags: tags?.split(",") });
            return c.json({ success: true, data: result });
        } catch (error) {
            Sentry.captureException(error);
            return c.json({ success: false, error: "Failed to fetch COC accounts" }, 500);
        }
    },
);

const createCocAccountBodySchema = z4.object({
    userId: z4.string().min(1, "userId is required"),
    tag: z4.string().min(1, "Account tag is required").max(20).regex(/^#/, "Account tag must start with #"),
    warWeight: z4.coerce.number().int().min(0).default(0),
    isExternal: z4.boolean().default(false),
});
const createCocAccountData = z4.object({
    account: cocAccountSchema,
});
app.post(
    "/coc-accounts",
    hasAccessAuthMiddleware(isAdmin),
    describeRoute({
        operationId: "createCocAccount",
        role: "Admin",
        description:
            "Manually links a Clash of Clans account to a member by tag, with an optional war weight and external flag. Unlike member-initiated linking, no in-game API token is required, so ownership of the tag is not verified.",
        tags: ["admin"],
        responses: {
            200: {
                description: "Linked COC account.",
                content: { "application/json": { schema: resolver(SuccessResponseSchema(createCocAccountData)) } },
            },
            400: { description: "Bad request.", content: { "application/json": { schema: resolver(ErrorResponseSchema) } } },
            401: { description: "Unauthorized.", content: { "application/json": { schema: resolver(ErrorResponseSchema) } } },
            404: { description: "Member not found.", content: { "application/json": { schema: resolver(ErrorResponseSchema) } } },
            409: { description: "Account already linked.", content: { "application/json": { schema: resolver(ErrorResponseSchema) } } },
            500: { description: "Server error.", content: { "application/json": { schema: resolver(ErrorResponseSchema) } } },
        },
    }),
    zValidator("json", createCocAccountBodySchema),
    async (c) => {
        try {
            const { userId, tag, warWeight, isExternal } = c.req.valid("json");

            const discordId = await getDiscordAccountId(userId);
            if (!discordId) return c.json({ success: false, error: "Selected member has no linked Discord account." }, 404);

            // No API-token check here: adding an account by tag alone is an admin-only power.
            let playerData;
            try {
                playerData = await cocClient.getPlayer(tag);
            } catch (error) {
                reportCocError(error);
                return c.json({ success: false, error: "Invalid account tag or failed to fetch player data." }, 400);
            }

            if (await isCocAccountLinked(playerData.tag)) {
                return c.json({ success: false, error: "This account is already linked." }, 409);
            }

            const account = await addCocAccount(discordId, playerData, { warWeight, isExternal });
            logAction(c, {
                action: "coc_account.create",
                targetType: "coc_account",
                targetId: account!.id,
                subjects: [entity("coc_account", account!.cocAccountTag, "target"), userEntity({ id: userId }, "owner")],
                changes: diffFields(null, account, ["warWeight", "isExternal"]),
                metadata: { manual: true },
            });
            return c.json({ success: true, data: { account } });
        } catch (error) {
            const { message, constraint, code } = getDbErrorMessage(error);
            if (code === "23505") return c.json({ success: false, error: "This account is already linked." }, 409);
            Sentry.captureException(error, { extra: { message, constraint, code } });
            return c.json({ success: false, error: "Failed to add account." }, 500);
        }
    },
);

const SHEET_ID_RE = /\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/;
const SHEET_GID_RE = /[?#&]gid=(\d+)/;
const syncCocAccountsBodySchema = z4.object({
    sheetUrl: z4.url(),
});
const syncCocAccountsData = z4.object({
    updated: z4.number(),
    skipped: z4.number(),
    notLinked: z4.array(z4.object({ tag: z4.string(), name: z4.string() })),
    notInSheet: z4.array(z4.object({ cocAccountTag: z4.string(), ownerName: z4.string().nullable() })),
});
app.post(
    "/coc-accounts/sync",
    hasAccessAuthMiddleware(isAdmin),
    describeRoute({
        operationId: "syncCocAccounts",
        role: "Admin",
        description:
            "Syncs Clash of Clans account stats from a link-viewable Google Sheet. Reads the sheet's CSV export (no API key), matches rows to accounts by tag, and updates clan, town hall, donations, clan games, capital gold and activity columns.",
        tags: ["admin"],
        responses: {
            200: {
                description: "Sync result.",
                content: { "application/json": { schema: resolver(SuccessResponseSchema(syncCocAccountsData)) } },
            },
            400: {
                description: "Invalid sheet URL or sheet not publicly viewable.",
                content: { "application/json": { schema: resolver(ErrorResponseSchema) } },
            },
            401: { description: "Unauthorized.", content: { "application/json": { schema: resolver(ErrorResponseSchema) } } },
            500: { description: "Server error.", content: { "application/json": { schema: resolver(ErrorResponseSchema) } } },
        },
    }),
    zValidator("json", syncCocAccountsBodySchema),
    async (c) => {
        try {
            const { sheetUrl } = c.req.valid("json");
            const sheetId = sheetUrl.match(SHEET_ID_RE)?.[1];
            if (!sheetId) return c.json({ success: false, error: "Not a valid Google Sheets URL" }, 400);
            const gid = sheetUrl.match(SHEET_GID_RE)?.[1] ?? "0";

            const csvUrl = `https://docs.google.com/spreadsheets/d/${sheetId}/export?format=csv&gid=${gid}`;
            let res: Response;
            try {
                res = await fetch(csvUrl, { redirect: "follow", signal: AbortSignal.timeout(20000) });
            } catch {
                return c.json({ success: false, error: "Could not reach Google Sheets" }, 400);
            }
            const body = await res.text();
            // A private sheet redirects to an HTML sign-in page instead of CSV.
            if (!res.ok || res.headers.get("content-type")?.includes("text/html") || body.trimStart().startsWith("<")) {
                return c.json(
                    { success: false, error: "Sheet isn't publicly viewable. Set sharing to 'Anyone with the link' (Viewer) and try again." },
                    400,
                );
            }

            let records: Record<string, string>[];
            try {
                records = parse(body, { columns: true, skip_empty_lines: true, relax_column_count: true, bom: true, trim: true }) as Record<
                    string,
                    string
                >[];
            } catch {
                return c.json({ success: false, error: "Could not parse the sheet as CSV" }, 400);
            }
            const header = records[0];
            if (!header || !("Tag" in header)) {
                return c.json({ success: false, error: "Sheet must have a header row with a 'Tag' column" }, 400);
            }

            const toInt = (v: string | undefined) => {
                const n = parseInt((v ?? "").replace(/,/g, ""), 10);
                return Number.isFinite(n) ? n : 0;
            };
            const rows = records
                .filter((r) => (r["Tag"] ?? "").trim() !== "")
                .map((r) => ({
                    cocAccountTag: (r["Tag"] ?? "").trim(),
                    name: (r["Name"] ?? r["Username"] ?? "").trim(),
                    currentClan: (r["Current Clan"] ?? "").trim() || null,
                    townHall: toInt(r["Town Hall"]),
                    totalDonated: toInt(r["Total Donated"]),
                    totalReceived: toInt(r["Total Received"]),
                    clanGames: toInt(r["Clan Games"]),
                    capitalGoldLooted: toInt(r["Capital Gold Looted"]),
                    capitalGoldContributed: toInt(r["Capital Gold Contributed"]),
                    activityScore: toInt(r["Activity Score"]),
                }));

            const skipped = records.length - rows.length;
            const { updated, changed, notFound, notInSheet } = await syncCocAccountStats(rows);
            const nameByTag = new Map(rows.map((r) => [r.cocAccountTag, r.name]));
            const notLinked = notFound.map((tag) => ({ tag, name: nameByTag.get(tag) ?? "" }));

            logAction(c, {
                action: "coc_account.sync",
                targetType: "coc_account",
                items: changed.map(({ before, row }) => ({
                    entity: entity("coc_account", before.cocAccountTag),
                    owner: userEntity({ discordId: before.discordUserId }),
                    changes: diffFields(before, row, SHEET_STAT_FIELDS),
                })),
                metadata: { sheetId, gid, updated, changed: changed.length, skipped, notLinked: notLinked.length, notInSheet: notInSheet.length },
            });

            return c.json({ success: true, data: { updated, skipped, notLinked, notInSheet } });
        } catch (error) {
            Sentry.captureException(error);
            return c.json({ success: false, error: "Failed to sync COC accounts" }, 500);
        }
    },
);

const FWA_FETCH_CONCURRENCY = 5;
const FWA_BROWSER_HEADERS = {
    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/150.0.0.0 Safari/537.36",
    Accept: "application/json,text/plain,*/*",
    "Accept-Language": "en-US,en;q=0.9",
};
type FwaMember = { tag: string; weight: number };

async function fetchFwaMembers(clanTag: string): Promise<FwaMember[]> {
    const tag = clanTag.replace(/^#/, "");
    const res = await fetch(`https://fwastats.com/Clan/${encodeURIComponent(tag)}/Members.json`, {
        headers: FWA_BROWSER_HEADERS,
        signal: AbortSignal.timeout(20000),
    });
    if (!res.ok) throw new Error(`FWA responded ${res.status}`);
    return (await res.json()) as FwaMember[];
}

const syncWarWeightsBodySchema = z4.object({
    members: z4
        .array(z4.object({ tag: z4.string().min(1).max(20), weight: z4.number().int().min(0) }))
        .max(50000)
        .optional(),
});
const syncWarWeightsData = z4.object({
    updated: z4.number(),
    notInFwa: z4.array(z4.object({ cocAccountTag: z4.string(), ownerName: z4.string().nullable() })),
    failedClans: z4.array(z4.object({ tag: z4.string(), name: z4.string().nullable() })),
});
app.post(
    "/coc-accounts/sync-war-weights",
    hasAccessAuthMiddleware(isAdmin),
    describeRoute({
        operationId: "syncCocAccountWarWeights",
        role: "Admin",
        description:
            "Bulk-updates war weights from FWA stats. With no body the server fetches every JPA clan's members from fwastats.com; clans it can't reach are returned in failedClans so staff can paste their Members.json into the `members` field. Rows are matched to accounts by tag; 0/unknown weights are skipped.",
        tags: ["admin"],
        responses: {
            200: {
                description: "Sync result.",
                content: { "application/json": { schema: resolver(SuccessResponseSchema(syncWarWeightsData)) } },
            },
            400: { description: "No JPA clans configured.", content: { "application/json": { schema: resolver(ErrorResponseSchema) } } },
            401: { description: "Unauthorized.", content: { "application/json": { schema: resolver(ErrorResponseSchema) } } },
            500: { description: "Server error.", content: { "application/json": { schema: resolver(ErrorResponseSchema) } } },
        },
    }),
    zValidator("json", syncWarWeightsBodySchema),
    async (c) => {
        try {
            const { members } = c.req.valid("json");

            const weightByTag = new Map<string, number>();
            const failedClans: { tag: string; name: string | null }[] = [];

            if (members && members.length > 0) {
                for (const m of members) {
                    if (m?.tag && typeof m.weight === "number" && m.weight > 0) weightByTag.set(m.tag, m.weight);
                }
            } else {
                const clans = await getAllClans();
                if (clans.length === 0) return c.json({ success: false, error: "No JPA clans are configured" }, 400);
                for (let i = 0; i < clans.length; i += FWA_FETCH_CONCURRENCY) {
                    const batch = clans.slice(i, i + FWA_FETCH_CONCURRENCY);
                    await Promise.all(
                        batch.map(async (clan) => {
                            try {
                                const fwa = await fetchFwaMembers(clan.cocClanTag);
                                for (const m of fwa) {
                                    // Skip 0/unknown weights so we never wipe an existing weight.
                                    if (m?.tag && typeof m.weight === "number" && m.weight > 0) weightByTag.set(m.tag, m.weight);
                                }
                            } catch (error) {
                                failedClans.push({ tag: clan.cocClanTag, name: clan.cocClanName });
                                Sentry.captureException(error);
                            }
                        }),
                    );
                }
            }

            const rows = Array.from(weightByTag, ([cocAccountTag, warWeight]) => ({ cocAccountTag, warWeight }));
            const { updated, changed, notInFwa } = await syncCocAccountWarWeights(rows);
            logAction(c, {
                action: "coc_account.sync_war_weights",
                targetType: "coc_account",
                items: changed.map(({ before, warWeight }) => ({
                    entity: entity("coc_account", before.cocAccountTag),
                    owner: userEntity({ discordId: before.discordUserId }),
                    changes: diffFields(before, { warWeight }, ["warWeight"]),
                })),
                metadata: {
                    updated,
                    changed: changed.length,
                    notInFwa: notInFwa.length,
                    failedClans: failedClans.length,
                    manual: !!(members && members.length),
                },
            });
            return c.json({ success: true, data: { updated, notInFwa, failedClans } });
        } catch (error) {
            Sentry.captureException(error);
            return c.json({ success: false, error: "Failed to sync war weights" }, 500);
        }
    },
);

const cocAccountIdPathSchema = z4.object({ id: rowId });
const updateCocAccountWeightBodySchema = z4.object({
    warWeight: z4.number().int().min(0),
});
const updateCocAccountWeightData = z4.object({
    account: cocAccountSchema,
});
app.put(
    "/coc-accounts/:id/weight",
    hasAccessAuthMiddleware(isAdmin),
    describeRoute({
        operationId: "updateCocAccountWarWeight",
        role: "Admin",
        description: "Updates the war weight of a linked Clash of Clans account.",
        tags: ["admin"],
        responses: {
            200: {
                description: "Updated COC account.",
                content: { "application/json": { schema: resolver(SuccessResponseSchema(updateCocAccountWeightData)) } },
            },
            401: { description: "Unauthorized.", content: { "application/json": { schema: resolver(ErrorResponseSchema) } } },
            404: { description: "Not found.", content: { "application/json": { schema: resolver(ErrorResponseSchema) } } },
            500: { description: "Server error.", content: { "application/json": { schema: resolver(ErrorResponseSchema) } } },
        },
    }),
    zValidator("param", cocAccountIdPathSchema),
    zValidator("json", updateCocAccountWeightBodySchema),
    async (c) => {
        try {
            const { id } = c.req.valid("param");
            const { warWeight } = c.req.valid("json");
            const result = await updateCocAccountWarWeight(id, warWeight);
            if (!result) return c.json({ success: false, error: "COC account not found" }, 404);
            const { account, before } = result;
            logAction(c, {
                action: "coc_account.weight_update",
                targetType: "coc_account",
                targetId: account.id,
                subjects: [entity("coc_account", account.cocAccountTag, "target"), userEntity({ discordId: account.discordUserId }, "owner")],
                changes: diffFields(before, account, ["warWeight"]),
                onlyIfChanged: true,
            });
            return c.json({ success: true, data: { account } });
        } catch (error) {
            Sentry.captureException(error);
            return c.json({ success: false, error: "Failed to update war weight" }, 500);
        }
    },
);

const updateCocAccountExternalBodySchema = z4.object({
    isExternal: z4.boolean(),
});
const updateCocAccountExternalData = z4.object({
    account: cocAccountSchema,
});
app.put(
    "/coc-accounts/:id/external",
    hasAccessAuthMiddleware(isAdmin),
    describeRoute({
        operationId: "updateCocAccountExternal",
        role: "Admin",
        description:
            "Sets whether a linked Clash of Clans account is external. Toggles either way, so staff can revert a member-marked external account back to a main account.",
        tags: ["admin"],
        responses: {
            200: {
                description: "Updated COC account.",
                content: { "application/json": { schema: resolver(SuccessResponseSchema(updateCocAccountExternalData)) } },
            },
            401: { description: "Unauthorized.", content: { "application/json": { schema: resolver(ErrorResponseSchema) } } },
            404: { description: "Not found.", content: { "application/json": { schema: resolver(ErrorResponseSchema) } } },
            500: { description: "Server error.", content: { "application/json": { schema: resolver(ErrorResponseSchema) } } },
        },
    }),
    zValidator("param", cocAccountIdPathSchema),
    zValidator("json", updateCocAccountExternalBodySchema),
    async (c) => {
        try {
            const { id } = c.req.valid("param");
            const { isExternal } = c.req.valid("json");
            const result = await updateCocAccountExternal(id, isExternal);
            if (!result) return c.json({ success: false, error: "COC account not found" }, 404);
            const { account, before } = result;
            logAction(c, {
                action: account.isExternal ? "coc_account.mark_external" : "coc_account.mark_main",
                targetType: "coc_account",
                targetId: account.id,
                subjects: [entity("coc_account", account.cocAccountTag, "target"), userEntity({ discordId: account.discordUserId }, "owner")],
                changes: diffFields(before, account, ["isExternal"]),
                onlyIfChanged: true,
            });
            return c.json({ success: true, data: { account } });
        } catch (error) {
            Sentry.captureException(error);
            return c.json({ success: false, error: "Failed to update external status" }, 500);
        }
    },
);

const updateCocAccountStatsBodySchema = z4
    .object({
        currentClan: z4.string().nullable(),
        totalDonated: z4.number().int().min(0),
        totalReceived: z4.number().int().min(0),
        clanGames: z4.number().int().min(0),
        capitalGoldLooted: z4.number().int().min(0),
        capitalGoldContributed: z4.number().int().min(0),
        activityScore: z4.number().int().min(0),
    })
    .partial()
    .refine((v) => Object.keys(v).length > 0, { message: "No fields to update" });
const updateCocAccountStatsData = z4.object({
    account: cocAccountSchema,
});
app.put(
    "/coc-accounts/:id/stats",
    hasAccessAuthMiddleware(isAdmin),
    describeRoute({
        operationId: "updateCocAccountStats",
        role: "Admin",
        description:
            "Manually edits the stat columns (clan, donations, clan games, capital gold, activity score) of a linked Clash of Clans account. Only the provided fields are written; the next Google Sheet sync overwrites them.",
        tags: ["admin"],
        responses: {
            200: {
                description: "Updated COC account.",
                content: { "application/json": { schema: resolver(SuccessResponseSchema(updateCocAccountStatsData)) } },
            },
            400: { description: "Invalid request.", content: { "application/json": { schema: resolver(ErrorResponseSchema) } } },
            401: { description: "Unauthorized.", content: { "application/json": { schema: resolver(ErrorResponseSchema) } } },
            404: { description: "Not found.", content: { "application/json": { schema: resolver(ErrorResponseSchema) } } },
            500: { description: "Server error.", content: { "application/json": { schema: resolver(ErrorResponseSchema) } } },
        },
    }),
    zValidator("param", cocAccountIdPathSchema),
    zValidator("json", updateCocAccountStatsBodySchema),
    async (c) => {
        try {
            const { id } = c.req.valid("param");
            const values = c.req.valid("json");
            const result = await updateCocAccountStats(id, values);
            if (!result) return c.json({ success: false, error: "COC account not found" }, 404);
            const { account, before } = result;
            logAction(c, {
                action: "coc_account.stats_update",
                targetType: "coc_account",
                targetId: account.id,
                subjects: [entity("coc_account", account.cocAccountTag, "target"), userEntity({ discordId: account.discordUserId }, "owner")],
                changes: diffFields(before, account, Object.keys(values) as (keyof typeof values)[]),
                onlyIfChanged: true,
            });
            return c.json({ success: true, data: { account } });
        } catch (error) {
            Sentry.captureException(error);
            return c.json({ success: false, error: "Failed to update COC account" }, 500);
        }
    },
);

const deleteCocAccountData = z4.object({
    account: cocAccountSchema,
});
app.delete(
    "/coc-accounts/:id",
    hasAccessAuthMiddleware(isAdmin),
    describeRoute({
        operationId: "deleteCocAccount",
        role: "Admin",
        description: "Permanently deletes a Clash of Clans account. Cascades to that account's CWL applications and cannot be undone.",
        tags: ["admin"],
        responses: {
            200: {
                description: "Deleted COC account.",
                content: { "application/json": { schema: resolver(SuccessResponseSchema(deleteCocAccountData)) } },
            },
            401: { description: "Unauthorized.", content: { "application/json": { schema: resolver(ErrorResponseSchema) } } },
            404: { description: "Not found.", content: { "application/json": { schema: resolver(ErrorResponseSchema) } } },
            500: { description: "Server error.", content: { "application/json": { schema: resolver(ErrorResponseSchema) } } },
        },
    }),
    zValidator("param", cocAccountIdPathSchema),
    async (c) => {
        try {
            const { id } = c.req.valid("param");
            const account = await deleteCocAccount(id);
            if (!account) return c.json({ success: false, error: "COC account not found" }, 404);
            logAction(c, {
                action: "coc_account.delete",
                targetType: "coc_account",
                targetId: account.id,
                subjects: [entity("coc_account", account.cocAccountTag, "target"), userEntity({ discordId: account.discordUserId }, "owner")],
                changes: diffFields(account, null, ["cocAccountTag", "warWeight", "isExternal", "townHall", "currentClan"]),
            });
            return c.json({ success: true, data: { account } });
        } catch (error) {
            Sentry.captureException(error);
            return c.json({ success: false, error: "Failed to delete COC account" }, 500);
        }
    },
);

const bulkDeleteCocAccountsBodySchema = z4.object({
    ids: z4.array(z4.number().int().min(1).max(2147483647)).min(1).max(200),
});
const bulkDeleteCocAccountsData = z4.object({
    count: z4.number(),
});
app.post(
    "/coc-accounts/delete-bulk",
    hasAccessAuthMiddleware(isAdmin),
    describeRoute({
        operationId: "deleteCocAccountsBulk",
        role: "Admin",
        description:
            "Permanently deletes many Clash of Clans accounts in one request. Cascades to each account's CWL applications and cannot be undone.",
        tags: ["admin"],
        responses: {
            200: {
                description: "Number of accounts deleted.",
                content: { "application/json": { schema: resolver(SuccessResponseSchema(bulkDeleteCocAccountsData)) } },
            },
            401: { description: "Unauthorized.", content: { "application/json": { schema: resolver(ErrorResponseSchema) } } },
            500: { description: "Server error.", content: { "application/json": { schema: resolver(ErrorResponseSchema) } } },
        },
    }),
    zValidator("json", bulkDeleteCocAccountsBodySchema),
    async (c) => {
        try {
            const { ids } = c.req.valid("json");
            const result = await deleteCocAccountsBulk(ids);
            logAction(c, {
                action: "coc_account.bulk_delete",
                targetType: "coc_account",
                items: result.accounts.map((a) => ({
                    entity: entity("coc_account", a.cocAccountTag),
                    owner: userEntity({ discordId: a.discordUserId }),
                    changes: diffFields(a, null, ["warWeight", "isExternal", "townHall"]),
                })),
                metadata: { count: result.count },
                onlyIfChanged: true,
            });
            return c.json({ success: true, data: { count: result.count } });
        } catch (error) {
            Sentry.captureException(error);
            return c.json({ success: false, error: "Failed to delete COC accounts" }, 500);
        }
    },
);

const getGuildNicknamesData = z4.object({
    nicknames: z4.record(z4.string(), z4.string()),
});
app.get(
    "/guild-nicknames",
    hasAccessAuthMiddleware(isAdmin),
    describeRoute({
        operationId: "getGuildNicknames",
        role: "Admin",
        description: "Live Discord id -> guild nickname map for the configured guild.",
        tags: ["admin"],
        responses: {
            200: {
                description: "Nickname map.",
                content: { "application/json": { schema: resolver(SuccessResponseSchema(getGuildNicknamesData)) } },
            },
            401: { description: "Unauthorized.", content: { "application/json": { schema: resolver(ErrorResponseSchema) } } },
            500: { description: "Server error.", content: { "application/json": { schema: resolver(ErrorResponseSchema) } } },
        },
    }),
    async (c) => {
        try {
            const nicknames = await getGuildNicknames();
            return c.json({ success: true, data: { nicknames } });
        } catch (error) {
            if (error instanceof DiscordRateLimitError || error instanceof DiscordUnavailableError) {
                return c.json({ success: true, data: { nicknames: {} } });
            }
            Sentry.captureException(error);
            return c.json({ success: false, error: "Failed to fetch guild nicknames" }, 500);
        }
    },
);

const refreshDiscordUsernamesData = z4.object({
    total: z4.number(),
    matched: z4.number(),
    updated: z4.number(),
});
app.post(
    "/refresh-discord-usernames",
    hasAccessAuthMiddleware(isSuperadmin),
    describeRoute({
        operationId: "refreshDiscordUsernames",
        role: "Superadmin",
        description: "Re-fetches Discord usernames from the guild member list and updates stored values.",
        tags: ["admin"],
        responses: {
            200: {
                description: "Backfill result.",
                content: { "application/json": { schema: resolver(SuccessResponseSchema(refreshDiscordUsernamesData)) } },
            },
            401: { description: "Unauthorized.", content: { "application/json": { schema: resolver(ErrorResponseSchema) } } },
            503: { description: "Discord unavailable.", content: { "application/json": { schema: resolver(ErrorResponseSchema) } } },
            500: { description: "Server error.", content: { "application/json": { schema: resolver(ErrorResponseSchema) } } },
        },
    }),
    async (c) => {
        try {
            const [usernames, users] = await Promise.all([getGuildUsernames(), getUsersWithDiscordAccounts()]);
            let matched = 0;
            let updated = 0;
            const items = [];
            for (const u of users) {
                const username = usernames.get(u.discordId);
                if (!username) continue;
                matched++;
                if (username !== u.discordUsername) {
                    await setUserDiscordUsername(u.userId, username);
                    updated++;
                    items.push({ entity: userEntity({ id: u.userId }), changes: diffFields(u, { discordUsername: username }, ["discordUsername"]) });
                }
            }
            logAction(c, {
                action: "user.usernames_refreshed",
                targetType: "user",
                items,
                metadata: { total: users.length, matched, updated },
                onlyIfChanged: true,
            });
            return c.json({ success: true, data: { total: users.length, matched, updated } });
        } catch (error) {
            if (error instanceof DiscordRateLimitError || error instanceof DiscordUnavailableError) {
                return c.json({ success: false, error: error.message }, 503);
            }
            Sentry.captureException(error);
            return c.json({ success: false, error: "Failed to refresh Discord usernames" }, 500);
        }
    },
);

export default app;
