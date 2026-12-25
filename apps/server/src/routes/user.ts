import { diffFields, entity, logAction, userEntity } from "@/lib/audit";
import { isAuthenticated, isVerified } from "@/lib/auth/functions";
import { cocClient, reportCocError } from "@/lib/coc";
import { config } from "@/lib/config";
import { getDbErrorMessage } from "@/lib/db/error";
import {
    addClanApplication,
    addCocAccount,
    addCwlApplication,
    getDiscordAccountId,
    getOpenClanApplications,
    getUserCocAccounts,
    getUserCwlApplications,
    importCocAccountsForUser,
    isCocAccountLinked,
    setUserCocAccountExternal,
    withdrawCwlApplication,
} from "@/lib/db/functions";
import { getImportableAccounts } from "@/lib/import-lookup";
import { hasAccessAuthMiddleware } from "@/lib/middlewares";
import { describeRoute } from "@/lib/openapi";
import { findAccount } from "@/lib/players";
import { getCachedSettings } from "@/lib/settings-cache";
import { ErrorResponseSchema, rowId, SessionSchema, SuccessResponseSchema, UserSchema, type AppEnv } from "@/lib/types";
import { verifyTurnstileToken } from "@/lib/utils/cf";
import * as Sentry from "@sentry/node";
import { Hono } from "hono";
import { resolver, validator as zValidator } from "hono-openapi";
import z4 from "zod/v4";

const app = new Hono<AppEnv>();

const getUserData = z4.object({
    user: UserSchema,
    session: SessionSchema,
});
app.get(
    "/",
    hasAccessAuthMiddleware(isAuthenticated),
    describeRoute({
        operationId: "getUser",
        role: "Public",
        description: "Fetches the current user's data.",
        tags: ["user"],
        responses: {
            200: {
                content: {
                    "application/json": {
                        schema: resolver(SuccessResponseSchema(getUserData)),
                    },
                },
                description: "User data fetched successfully.",
            },
            401: {
                content: {
                    "application/json": {
                        schema: resolver(ErrorResponseSchema),
                    },
                },
                description: "Unauthorized.",
            },
            500: {
                content: {
                    "application/json": {
                        schema: resolver(ErrorResponseSchema),
                    },
                },
                description: "Internal server error.",
            },
        },
    }),
    async (c) => {
        const user = c.get("user");
        const session = c.get("session");
        return c.json({
            success: true,
            data: { user, session },
        });
    },
);

const getUserFeatures = z4.object({
    applicationsEnabled: z4.boolean(),
    cwlEnabled: z4.boolean(),
});
app.get(
    "/features",
    hasAccessAuthMiddleware(isAuthenticated),
    describeRoute({
        operationId: "getUserFeatures",
        role: "Public",
        description: "Fetches the site feature flags relevant to the current user.",
        tags: ["user"],
        responses: {
            200: {
                content: {
                    "application/json": {
                        schema: resolver(SuccessResponseSchema(getUserFeatures)),
                    },
                },
                description: "Feature flags fetched successfully.",
            },
            401: {
                content: {
                    "application/json": {
                        schema: resolver(ErrorResponseSchema),
                    },
                },
                description: "Unauthorized.",
            },
            500: {
                content: {
                    "application/json": {
                        schema: resolver(ErrorResponseSchema),
                    },
                },
                description: "Internal server error.",
            },
        },
    }),
    async (c) => {
        try {
            const settings = await getCachedSettings();
            return c.json({
                success: true,
                data: {
                    applicationsEnabled: settings?.applicationsEnabled ?? false,
                    cwlEnabled: settings?.cwlEnabled ?? false,
                },
            });
        } catch (error) {
            Sentry.captureException(error);
            return c.json({ success: false, error: "Failed to fetch feature flags." }, 500);
        }
    },
);

const getUserAccounts = z4.object({
    accounts: z4.array(
        z4.object({
            id: z4.number(),
            discordUserId: z4.string(),
            cocAccountTag: z4.string(),
            warWeight: z4.number(),
            isExternal: z4.boolean(),
        }),
    ),
});
app.get(
    "/accounts",
    hasAccessAuthMiddleware(isVerified),
    describeRoute({
        operationId: "getUserAccounts",
        role: "Verified",
        description: "Fetches the current user's Clash of Clans accounts.",
        tags: ["user"],
        responses: {
            200: {
                content: {
                    "application/json": {
                        schema: resolver(SuccessResponseSchema(getUserAccounts)),
                    },
                },
                description: "User accounts fetched successfully.",
            },
            401: {
                content: {
                    "application/json": {
                        schema: resolver(ErrorResponseSchema),
                    },
                },
                description: "Unauthorized.",
            },
            500: {
                content: {
                    "application/json": {
                        schema: resolver(ErrorResponseSchema),
                    },
                },
                description: "Internal server error.",
            },
        },
    }),
    async (c) => {
        const user = c.get("user");
        const session = c.get("session");
        if (!user || !session) {
            return c.json(
                {
                    success: false,
                    error: "Unauthorized",
                },
                401,
            );
        }
        const discordId = await getDiscordAccountId(user.id);
        if (!discordId) {
            return c.json(
                {
                    success: false,
                    error: "No linked Discord account found.",
                },
                500,
            );
        }
        const accounts = await getUserCocAccounts(discordId);
        return c.json({
            success: true,
            data: { accounts },
        });
    },
);

const postImportAccountsData = z4.object({
    imported: z4.array(
        z4.object({
            cocAccountTag: z4.string(),
            warWeight: z4.number(),
        }),
    ),
    available: z4.number(),
});
app.post(
    "/accounts/import",
    hasAccessAuthMiddleware(isAuthenticated),
    describeRoute({
        operationId: "importUserAccounts",
        role: "Public",
        description:
            "Imports any pre-existing Clash of Clans accounts linked to the user's Discord ID from the migration dataset. Skips accounts already linked. Upgrades the user to 'verified' if at least one account was imported.",
        tags: ["user"],
        responses: {
            200: {
                content: {
                    "application/json": {
                        schema: resolver(SuccessResponseSchema(postImportAccountsData)),
                    },
                },
                description: "Accounts imported (or nothing to import).",
            },
            401: {
                content: {
                    "application/json": {
                        schema: resolver(ErrorResponseSchema),
                    },
                },
                description: "Unauthorized.",
            },
            500: {
                content: {
                    "application/json": {
                        schema: resolver(ErrorResponseSchema),
                    },
                },
                description: "Internal server error.",
            },
        },
    }),
    async (c) => {
        const user = c.get("user");
        const session = c.get("session");
        if (!user || !session) {
            return c.json({ success: false, error: "Unauthorized" }, 401);
        }

        const discordId = await getDiscordAccountId(user.id);
        if (!discordId) {
            return c.json({ success: false, error: "No linked Discord account found." }, 500);
        }

        const candidates = await getImportableAccounts(discordId);
        if (candidates.length === 0) {
            return c.json({
                success: true,
                data: { imported: [], available: 0 },
            });
        }

        try {
            const inserted = await importCocAccountsForUser(user.id, discordId, candidates);
            if (inserted.length > 0) {
                logAction(c, {
                    action: "coc_account.import",
                    targetType: "coc_account",
                    subjects: [userEntity({ id: user.id }, "owner")],
                    items: inserted.map((row) => ({
                        entity: entity("coc_account", row.cocAccountTag),
                        changes: diffFields(null, row, ["warWeight"]),
                    })),
                    metadata: { count: inserted.length },
                });
            }
            return c.json({
                success: true,
                data: {
                    imported: inserted.map((row) => ({ cocAccountTag: row.cocAccountTag, warWeight: row.warWeight })),
                    available: candidates.length,
                },
            });
        } catch (error) {
            Sentry.captureException(error);
            return c.json({ success: false, error: "Failed to import accounts." }, 500);
        }
    },
);

const postApplyAccountBody = z4
    .object({
        cocAccountTag: z4.string().min(1, "Account tag is required").max(20).regex(/^#/, "Account tag must start with #"),
        apiToken: z4.string().min(1, "API token is required").max(500),
        captchaToken: z4.string().max(2048).nullish(),
        isExternal: z4.boolean().optional().default(false),
        warWeight: z4.int().min(1, "War weight is required").max(9999999).optional(),
    })
    .refine((d) => !d.isExternal || typeof d.warWeight === "number", {
        message: "War weight is required for external accounts",
        path: ["warWeight"],
    });
const postApplyAccountData = z4.object({
    application: z4
        .object({
            id: z4.number(),
            cocAccountTag: z4.string(),
            cocAccountData: z4.unknown(),
            discordUserId: z4.string(),
            status: z4.string(),
            createdAt: z4.date(),
        })
        .optional(),
    account: z4
        .object({
            id: z4.number(),
            cocAccountTag: z4.string(),
            warWeight: z4.number(),
            isExternal: z4.boolean(),
        })
        .optional(),
});
app.post(
    "/accounts/apply",
    hasAccessAuthMiddleware(isAuthenticated),
    describeRoute({
        operationId: "applyUserAccount",
        role: "Public",
        description: "Submits a clan application for a Clash of Clans account after verifying ownership.",
        tags: ["user"],
        responses: {
            200: {
                content: {
                    "application/json": {
                        schema: resolver(SuccessResponseSchema(postApplyAccountData)),
                    },
                },
                description: "Application submitted successfully.",
            },
            400: {
                content: {
                    "application/json": {
                        schema: resolver(ErrorResponseSchema),
                    },
                },
                description: "Bad request (captcha failed or token verification failed).",
            },
            401: {
                content: {
                    "application/json": {
                        schema: resolver(ErrorResponseSchema),
                    },
                },
                description: "Unauthorized.",
            },
            403: {
                content: {
                    "application/json": {
                        schema: resolver(ErrorResponseSchema),
                    },
                },
                description: "Applications closed, or external account add requires a verified member.",
            },
            409: {
                content: {
                    "application/json": {
                        schema: resolver(ErrorResponseSchema),
                    },
                },
                description: "Application already exists for this account.",
            },
            500: {
                content: {
                    "application/json": {
                        schema: resolver(ErrorResponseSchema),
                    },
                },
                description: "Internal server error.",
            },
        },
    }),
    zValidator("json", postApplyAccountBody),
    async (c) => {
        const user = c.get("user");
        const session = c.get("session");
        if (!user || !session) {
            return c.json({ success: false, error: "Unauthorized" }, 401);
        }

        const settings = await getCachedSettings();
        if (!settings?.applicationsEnabled) {
            return c.json({ success: false, error: "Applications are currently closed." }, 403);
        }

        const { cocAccountTag: typedTag, apiToken, captchaToken, isExternal, warWeight } = c.req.valid("json");

        if (config.NODE_ENV !== "development") {
            const isCaptchaValid = await verifyTurnstileToken(captchaToken);
            if (!isCaptchaValid) {
                return c.json({ success: false, error: "Captcha verification failed." }, 400);
            }
        }

        let playerData;
        try {
            playerData = await cocClient.getPlayer(typedTag);
        } catch (error) {
            reportCocError(error);
            return c.json({ success: false, error: "Invalid account tag or failed to fetch player data." }, 400);
        }
        // The game accepts `#abc` for `#ABC`, so storing the typed tag could link one account twice.
        const cocAccountTag = playerData.tag;

        if (config.NODE_ENV !== "development") {
            try {
                const verifyResult = await cocClient.verifyPlayerToken(cocAccountTag, apiToken);
                if (verifyResult.status !== "ok") {
                    return c.json({ success: false, error: "API token verification failed. This account does not belong to you." }, 400);
                }
            } catch (error) {
                Sentry.captureException(error);
                return c.json({ success: false, error: "Failed to verify API token." }, 500);
            }
        }

        const discordId = await getDiscordAccountId(user.id);
        if (!discordId) {
            return c.json({ success: false, error: "No linked Discord account found." }, 500);
        }

        if (await isCocAccountLinked(cocAccountTag)) {
            return c.json({ success: false, error: "This account is already linked." }, 409);
        }

        // External accounts skip the admin approval flow and are linked directly, so this stays verified-only.
        if (isExternal) {
            const verified = await isVerified(user.id);
            if (!verified.success) {
                return c.json({ success: false, error: "Only verified members can add external accounts." }, 403);
            }
            try {
                const account = await addCocAccount(discordId, playerData, { warWeight, isExternal: true });
                logAction(c, {
                    action: "coc_account.create",
                    targetType: "coc_account",
                    targetId: account!.id,
                    subjects: [entity("coc_account", account!.cocAccountTag, "target"), userEntity({ id: user.id }, "owner")],
                    changes: diffFields(null, account, ["warWeight", "isExternal"]),
                });
                return c.json({
                    success: true,
                    data: { account },
                });
            } catch (error) {
                const { message, constraint, code } = getDbErrorMessage(error);
                if (code === "23505") {
                    return c.json({ success: false, error: "This account is already linked." }, 409);
                }

                Sentry.captureException(error, { extra: { message, constraint, code } });
                return c.json({ success: false, error: "Failed to add account." }, 500);
            }
        }

        try {
            const application = await addClanApplication(discordId, cocAccountTag, playerData);
            logAction(c, {
                action: "clan_application.create",
                targetType: "clan_application",
                targetId: application.id,
                subjects: [userEntity({ id: user.id }, "applicant"), entity("coc_account", application.cocAccountTag, "account")],
                changes: diffFields(null, application, ["cocAccountTag", "status"]),
            });
            return c.json({
                success: true,
                data: { application },
            });
        } catch (error) {
            const { message, constraint, code } = getDbErrorMessage(error);
            if (code === "23505") {
                return c.json({ success: false, error: "Application already exists for this account." }, 409);
            }

            Sentry.captureException(error, { extra: { message, constraint, code } });
            return c.json({ success: false, error: "Failed to submit application." }, 500);
        }
    },
);

const putAccountExternalPathSchema = z4.object({
    id: rowId,
});
const putAccountExternalData = z4.object({
    account: z4.object({
        id: z4.number(),
        discordUserId: z4.string(),
        cocAccountTag: z4.string(),
        warWeight: z4.number(),
        isExternal: z4.boolean(),
    }),
});
app.put(
    "/accounts/:id/external",
    hasAccessAuthMiddleware(isVerified),
    describeRoute({
        operationId: "setUserAccountExternal",
        role: "Verified",
        description:
            "Converts one of the current user's own Clash of Clans accounts to external. One-way — this endpoint cannot revert an account to main; use PUT /admin/coc-accounts/{id}/external for that. War weight is left unchanged.",
        tags: ["user"],
        responses: {
            200: {
                content: {
                    "application/json": {
                        schema: resolver(SuccessResponseSchema(putAccountExternalData)),
                    },
                },
                description: "Account converted to external successfully.",
            },
            401: {
                content: {
                    "application/json": {
                        schema: resolver(ErrorResponseSchema),
                    },
                },
                description: "Unauthorized.",
            },
            404: {
                content: {
                    "application/json": {
                        schema: resolver(ErrorResponseSchema),
                    },
                },
                description: "Account not found or not linked to the current user.",
            },
            500: {
                content: {
                    "application/json": {
                        schema: resolver(ErrorResponseSchema),
                    },
                },
                description: "Internal server error.",
            },
        },
    }),
    zValidator("param", putAccountExternalPathSchema),
    async (c) => {
        const user = c.get("user");
        const session = c.get("session");
        if (!user || !session) {
            return c.json({ success: false, error: "Unauthorized" }, 401);
        }

        const { id } = c.req.valid("param");

        const discordId = await getDiscordAccountId(user.id);
        if (!discordId) {
            return c.json({ success: false, error: "No linked Discord account found." }, 500);
        }

        try {
            const result = await setUserCocAccountExternal(id, discordId);
            if (!result) {
                return c.json({ success: false, error: "Account not found or not linked to your profile." }, 404);
            }
            const { account, before } = result;
            logAction(c, {
                action: "coc_account.mark_external",
                targetType: "coc_account",
                targetId: account.id,
                subjects: [entity("coc_account", account.cocAccountTag, "target"), userEntity({ id: user.id }, "owner")],
                changes: diffFields(before, account, ["isExternal"]),
                onlyIfChanged: true,
            });
            return c.json({
                success: true,
                data: { account },
            });
        } catch (error) {
            Sentry.captureException(error);
            return c.json({ success: false, error: "Failed to update account." }, 500);
        }
    },
);

const getCwlApplicationsData = z4.object({
    applications: z4.array(
        z4.object({
            id: z4.number(),
            discordUserId: z4.string(),
            discordUsername: z4.string(),
            cocAccountName: z4.string(),
            cocAccountTag: z4.string(),
            cocAccountClan: z4.string().nullable(),
            cocAccountWeight: z4.number(),
            isExternal: z4.boolean(),
            seasonId: z4.number(),
            seasonName: z4.string(),
            month: z4.string(),
            year: z4.number(),
            preferenceNum: z4.number(),
            appliedAt: z4.date(),
            assignedTo: z4.string().nullable(),
        }),
    ),
    currentSeasonId: z4.number().nullable(),
});
app.get(
    "/cwl",
    hasAccessAuthMiddleware(isVerified),
    describeRoute({
        operationId: "getUserCwlApplications",
        role: "Verified",
        description: "Fetches the current user's CWL applications.",
        tags: ["user"],
        responses: {
            200: {
                content: {
                    "application/json": {
                        schema: resolver(SuccessResponseSchema(getCwlApplicationsData)),
                    },
                },
                description: "CWL applications fetched successfully.",
            },
            401: {
                content: {
                    "application/json": {
                        schema: resolver(ErrorResponseSchema),
                    },
                },
                description: "Unauthorized.",
            },
            500: {
                content: {
                    "application/json": {
                        schema: resolver(ErrorResponseSchema),
                    },
                },
                description: "Internal server error.",
            },
        },
    }),
    async (c) => {
        const user = c.get("user");
        const session = c.get("session");
        if (!user || !session) {
            return c.json({ success: false, error: "Unauthorized" }, 401);
        }

        const discordId = await getDiscordAccountId(user.id);
        if (!discordId) {
            return c.json({ success: false, error: "No linked Discord account found." }, 500);
        }

        try {
            const [applications, settings] = await Promise.all([getUserCwlApplications(discordId), getCachedSettings()]);
            return c.json({
                success: true,
                data: { applications, currentSeasonId: settings?.currentCwlSeasonId ?? null },
            });
        } catch (error) {
            Sentry.captureException(error);
            return c.json({ success: false, error: "Failed to fetch CWL applications." }, 500);
        }
    },
);

const postCwlApplyBody = z4.object({
    preferenceNum: z4.int().min(1).max(99),
    tag: z4.string().min(1, "Account tag is required").max(20).regex(/^#/, "Account tag must start with #"),
    accountClan: z4.string().max(50).nullable().optional(),
});
const postCwlApplyData = z4.object({
    application: z4.object({
        id: z4.number(),
        cocAccountTag: z4.string(),
        cocAccountClan: z4.string().nullable(),
        cocAccountWeight: z4.number(),
        preferenceNum: z4.number(),
        month: z4.string(),
        year: z4.number(),
        appliedAt: z4.date(),
    }),
});
app.post(
    "/cwl/apply",
    hasAccessAuthMiddleware(isVerified),
    describeRoute({
        operationId: "applyCwl",
        role: "Verified",
        description: "Submits a CWL application for a Clash of Clans account.",
        tags: ["user"],
        responses: {
            200: {
                content: {
                    "application/json": {
                        schema: resolver(SuccessResponseSchema(postCwlApplyData)),
                    },
                },
                description: "CWL application submitted successfully.",
            },
            400: {
                content: {
                    "application/json": {
                        schema: resolver(ErrorResponseSchema),
                    },
                },
                description: "Bad request (invalid tag or failed to fetch player data).",
            },
            401: {
                content: {
                    "application/json": {
                        schema: resolver(ErrorResponseSchema),
                    },
                },
                description: "Unauthorized.",
            },
            409: {
                content: {
                    "application/json": {
                        schema: resolver(ErrorResponseSchema),
                    },
                },
                description: "Duplicate preference number for this account or user.",
            },
            500: {
                content: {
                    "application/json": {
                        schema: resolver(ErrorResponseSchema),
                    },
                },
                description: "Internal server error.",
            },
        },
    }),
    zValidator("json", postCwlApplyBody),
    async (c) => {
        const user = c.get("user");
        const session = c.get("session");
        if (!user || !session) {
            return c.json({ success: false, error: "Unauthorized" }, 401);
        }

        const settings = await getCachedSettings();
        if (!settings?.cwlEnabled) {
            return c.json({ success: false, error: "CWL applications are currently closed." }, 403);
        }
        if (!settings.currentCwlSeasonId) {
            return c.json({ success: false, error: "No active CWL season is set." }, 403);
        }

        const { preferenceNum, tag: typedTag, accountClan } = c.req.valid("json");

        const discordId = await getDiscordAccountId(user.id);
        if (!discordId) {
            return c.json({ success: false, error: "No linked Discord account found." }, 500);
        }

        const userAccounts = await getUserCocAccounts(discordId);
        const matchedAccount = findAccount(userAccounts, typedTag);
        if (!matchedAccount) {
            return c.json({ success: false, error: "This account is not linked to your profile. Link it first to apply." }, 400);
        }
        const { cocAccountTag: tag, warWeight: resolvedWeight } = matchedAccount;

        const isExternal = matchedAccount.isExternal;
        if (!isExternal && (typeof accountClan !== "string" || accountClan.trim().length === 0)) {
            return c.json({ success: false, error: "Account clan is required.", path: ["accountClan"] }, 400);
        }

        let playerData;
        try {
            playerData = await cocClient.getPlayer(tag);
        } catch (error) {
            reportCocError(error);
            return c.json({ success: false, error: "Invalid account tag or failed to fetch player data." }, 400);
        }

        try {
            const application = await addCwlApplication({
                discordUserId: discordId,
                discordUsername: user.name,
                cocAccountName: playerData.name,
                cocAccountTag: tag,
                cocAccountClan: isExternal ? null : (accountClan ?? null),
                preferenceNum,
                seasonId: settings.currentCwlSeasonId,
            });
            logAction(c, {
                action: "cwl_application.create",
                targetType: "cwl_application",
                targetId: application.id,
                subjects: [
                    userEntity({ id: user.id }, "applicant"),
                    entity("coc_account", tag, "account"),
                    entity("cwl_season", application.seasonId, "season"),
                ],
                changes: diffFields(null, application, ["preferenceNum", "cocAccountClan"]),
                metadata: { isExternal },
            });
            return c.json({
                success: true,
                data: { application: { ...application, cocAccountWeight: resolvedWeight } },
            });
        } catch (error) {
            const { message, constraint, code } = getDbErrorMessage(error);
            if (code === "23505") {
                const errorMessage =
                    constraint === "cwl_table_accountTag_season_unique"
                        ? "You've already applied with this account this season."
                        : "This preference number is already in use. Each preference number can only be used once per account and per user.";
                return c.json({ success: false, error: errorMessage }, 409);
            }

            Sentry.captureException(error, { extra: { message, constraint, code } });
            return c.json({ success: false, error: "Failed to submit CWL application." }, 500);
        }
    },
);

const getUserApplicationsData = z4.object({
    applications: z4.array(
        z4.object({
            id: z4.number(),
            cocAccountTag: z4.string(),
            name: z4.string().nullable(),
            townHall: z4.number().nullable(),
            status: z4.enum(["pending", "accepted", "rejected"]),
            createdAt: z4.date(),
        }),
    ),
});
app.get(
    "/applications",
    hasAccessAuthMiddleware(isAuthenticated),
    describeRoute({
        operationId: "getUserApplications",
        role: "Public",
        description: "Fetches the current user's own clan applications that are pending or were rejected.",
        tags: ["user"],
        responses: {
            200: {
                description: "The user's open applications.",
                content: { "application/json": { schema: resolver(SuccessResponseSchema(getUserApplicationsData)) } },
            },
            401: { description: "Unauthorized.", content: { "application/json": { schema: resolver(ErrorResponseSchema) } } },
            500: { description: "Server error.", content: { "application/json": { schema: resolver(ErrorResponseSchema) } } },
        },
    }),
    async (c) => {
        try {
            const discordId = await getDiscordAccountId(c.get("user")!.id);
            return c.json({ success: true, data: { applications: discordId ? await getOpenClanApplications(discordId) : [] } });
        } catch (error) {
            Sentry.captureException(error);
            return c.json({ success: false, error: "Failed to fetch your applications." }, 500);
        }
    },
);

const withdrawCwlPathSchema = z4.object({ id: rowId });
const withdrawCwlData = z4.object({ id: z4.number() });
app.delete(
    "/cwl/:id",
    hasAccessAuthMiddleware(isVerified),
    describeRoute({
        operationId: "withdrawCwl",
        role: "Verified",
        description: "Withdraws one of the current user's own sign-ups for the current season, while sign-ups are open and it has no clan yet.",
        tags: ["user"],
        responses: {
            200: {
                description: "The sign-up was withdrawn.",
                content: { "application/json": { schema: resolver(SuccessResponseSchema(withdrawCwlData)) } },
            },
            401: { description: "Unauthorized.", content: { "application/json": { schema: resolver(ErrorResponseSchema) } } },
            403: { description: "Sign-ups are closed.", content: { "application/json": { schema: resolver(ErrorResponseSchema) } } },
            409: {
                description: "Not found, or already placed in a clan.",
                content: { "application/json": { schema: resolver(ErrorResponseSchema) } },
            },
            500: { description: "Server error.", content: { "application/json": { schema: resolver(ErrorResponseSchema) } } },
        },
    }),
    zValidator("param", withdrawCwlPathSchema),
    async (c) => {
        try {
            const user = c.get("user")!;
            const settings = await getCachedSettings();
            if (!settings?.cwlEnabled || !settings.currentCwlSeasonId) {
                return c.json({ success: false, error: "CWL sign-ups are closed. Ask a manager to take you off the list." }, 403);
            }
            const discordId = await getDiscordAccountId(user.id);
            const { id } = c.req.valid("param");
            const withdrawn = discordId && (await withdrawCwlApplication(id, discordId, settings.currentCwlSeasonId));
            if (!withdrawn) return c.json({ success: false, error: "This account already has a clan, or isn't signed up anymore." }, 409);
            logAction(c, {
                action: "cwl_application.withdraw",
                targetType: "cwl_application",
                targetId: id,
                subjects: [
                    userEntity({ id: user.id }, "applicant"),
                    entity("coc_account", withdrawn.cocAccountTag, "account"),
                    entity("cwl_season", withdrawn.seasonId, "season"),
                ],
                changes: diffFields(withdrawn, null, ["preferenceNum", "cocAccountClan"]),
            });
            return c.json({ success: true, data: { id } });
        } catch (error) {
            Sentry.captureException(error);
            return c.json({ success: false, error: "Failed to withdraw the sign-up." }, 500);
        }
    },
);

export default app;
