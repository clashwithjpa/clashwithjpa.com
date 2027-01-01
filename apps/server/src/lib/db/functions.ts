import { cocClient } from "@/lib/coc";
import { fetchEach } from "@/lib/coc/players";
import { db } from "@/lib/db";
import {
    account,
    apikey,
    apiKeyUsageTable,
    auditLogTable,
    clanApplicationStatusEnum,
    clanApplicationTable,
    clanInfoTable,
    cocAccountTable,
    cwlApplicationTable,
    cwlBonusTable,
    cwlClanInfoTable,
    cwlSeasonTable,
    session,
    settingsTable,
    user,
} from "@/lib/db/schema";
import { strikesByUser } from "@/lib/strikes/ledger";
import { playerValues, savedGameTag } from "@/lib/sync/store";
import { gameTag, type APIPlayer } from "@repo/clashofclans-api";
import { and, asc, count, desc, eq, getTableColumns, gte, ilike, inArray, isNotNull, isNull, lte, min, ne, or, sql, type SQL } from "drizzle-orm";
import { getTableConfig } from "drizzle-orm/pg-core";

export async function getUserCocAccounts(discordUserId: string) {
    const cocAccounts = await db.select().from(cocAccountTable).where(eq(cocAccountTable.discordUserId, discordUserId));

    return cocAccounts;
}

export async function getCocAccountOwner(cocAccountTag: string) {
    const result = await db
        .select({ discordUserId: cocAccountTable.discordUserId })
        .from(cocAccountTable)
        .where(eq(cocAccountTable.cocAccountTag, cocAccountTag))
        .limit(1);

    return result[0]?.discordUserId ?? null;
}

export async function getDiscordAccountId(userId: string): Promise<string | null> {
    const result = await db
        .select({ accountId: account.accountId })
        .from(account)
        .where(and(eq(account.userId, userId), eq(account.providerId, "discord")))
        .orderBy(account.createdAt)
        .limit(1);

    return result[0]?.accountId ?? null;
}

export async function getUserNameById(userId: string): Promise<string | null> {
    const result = await db.select({ name: user.name }).from(user).where(eq(user.id, userId)).limit(1);
    return result[0]?.name ?? null;
}

// Re-read on every request, so a demotion, a ban or an access revocation hits existing keys immediately.
export async function getApiKeyOwner(userId: string) {
    const result = await db.select().from(user).where(eq(user.id, userId)).limit(1);
    return result[0] ?? null;
}

export async function getUsersWithDiscordAccounts(): Promise<{ userId: string; discordId: string; discordUsername: string | null }[]> {
    return db
        .select({ userId: user.id, discordId: account.accountId, discordUsername: user.discordUsername })
        .from(user)
        .innerJoin(account, eq(account.userId, user.id));
}

export async function getRolesByDiscordIds(discordIds: string[]): Promise<Map<string, string>> {
    if (discordIds.length === 0) return new Map();
    const rows = await db
        .select({ discordId: account.accountId, role: user.role })
        .from(account)
        .innerJoin(user, eq(user.id, account.userId))
        .where(and(eq(account.providerId, "discord"), inArray(account.accountId, discordIds)));
    return new Map(rows.map((r) => [r.discordId, r.role ?? "unverified"]));
}

export async function setUserDiscordUsername(userId: string, discordUsername: string): Promise<void> {
    await db.update(user).set({ discordUsername }).where(eq(user.id, userId));
}

export async function setUserApiAccess(userId: string, apiAccess: boolean) {
    return db.transaction(async (tx) => {
        const [before] = await tx.select({ apiAccess: user.apiAccess }).from(user).where(eq(user.id, userId)).for("update");
        if (!before) return null;
        const [updated] = await tx.update(user).set({ apiAccess }).where(eq(user.id, userId)).returning({ id: user.id, name: user.name });
        return { ...updated!, previousApiAccess: before.apiAccess ?? false };
    });
}

export async function addCocAccount(discordUserId: string, player: APIPlayer, opts: { warWeight?: number; isExternal?: boolean } = {}) {
    const result = await db
        .insert(cocAccountTable)
        .values({
            discordUserId,
            cocAccountTag: player.tag,
            warWeight: opts.warWeight,
            isExternal: opts.isExternal,
            townHall: player.townHallLevel,
            ...playerValues(player),
            seenAt: new Date(),
        })
        .returning();

    return result[0];
}

export async function getOpenClanApplications(discordUserId: string) {
    return db
        .select({
            id: clanApplicationTable.id,
            cocAccountTag: clanApplicationTable.cocAccountTag,
            name: sql<string | null>`${clanApplicationTable.cocAccountData}->>'name'`,
            townHall: sql<number | null>`(${clanApplicationTable.cocAccountData}->>'townHallLevel')::int`,
            status: clanApplicationTable.status,
            createdAt: clanApplicationTable.createdAt,
        })
        .from(clanApplicationTable)
        .where(and(eq(clanApplicationTable.discordUserId, discordUserId), ne(clanApplicationTable.status, "accepted")))
        .orderBy(desc(clanApplicationTable.createdAt));
}

export async function isCocAccountLinked(tag: string) {
    return (await db.$count(cocAccountTable, eq(savedGameTag(cocAccountTable.cocAccountTag), gameTag(tag)))) > 0;
}

export async function addClanApplication(discordUserId: string, cocAccountTag: string, cocAccountData: unknown) {
    const result = await db.insert(clanApplicationTable).values({ discordUserId, cocAccountTag, cocAccountData }).returning();

    return result[0]!;
}

export async function getClans() {
    const result = await db.select().from(clanInfoTable);
    return Object.fromEntries(
        result.map(({ id, ...clan }) => [
            clan.cocClanTag,
            {
                clanTag: clan.cocClanTag,
                clanCode: clan.cocClanCode,
                clanName: clan.cocClanName,
                clanBadge: clan.cocClanBadge,
                clanLevel: clan.cocClanLevel,
                discord: {
                    clanRoleId: clan.discordClanRoleId,
                    clanChannelId: clan.discordClanChannelId,
                    memberRoleId: clan.discordMemberRoleId,
                    elderRoleId: clan.discordElderRoleId,
                    coleaderRoleId: clan.discordColeaderRoleId,
                    leaderRoleId: clan.discordLeaderRoleId,
                    leaderId: clan.discordLeaderId,
                },
                requirements: {
                    attacks: clan.attacksRequirement,
                    clangames: clan.clangamesRequirement,
                    donations: clan.donationsRequirement,
                },
            },
        ]),
    );
}

export async function resolveFamilyClanTag(clan: string | null | undefined): Promise<string | null> {
    const value = clan?.trim();
    if (!value) return null;
    if (value.startsWith("#")) return value;
    const rows = await db.select({ tag: clanInfoTable.cocClanTag }).from(clanInfoTable).where(eq(clanInfoTable.cocClanName, value)).limit(2);
    return rows.length === 1 ? rows[0]!.tag : null;
}

export async function getClansWithRequirements() {
    const result = await db
        .select({
            cocClanTag: clanInfoTable.cocClanTag,
            requiredAttacks: clanInfoTable.attacksRequirement,
            requiredClangames: clanInfoTable.clangamesRequirement,
            requiredDonations: clanInfoTable.donationsRequirement,
        })
        .from(clanInfoTable);

    return Object.fromEntries(
        result.map((clan) => [
            clan.cocClanTag,
            {
                requiredAttacks: clan.requiredAttacks,
                requiredClangames: clan.requiredClangames,
                requiredDonations: clan.requiredDonations,
            },
        ]),
    );
}

export async function getRules(): Promise<string | null> {
    const result = await db.select({ rulesContent: settingsTable.rulesContent }).from(settingsTable).orderBy(desc(settingsTable.updatedAt)).limit(1);

    return result[0]?.rulesContent ?? null;
}

export async function setRules(rulesContent: string): Promise<{ rules: string; previous: string | null }> {
    const previous = await getRules();
    const result = await db
        .insert(settingsTable)
        .values({ rulesContent, updatedAt: new Date() })
        .onConflictDoUpdate({
            target: settingsTable.id,
            set: { rulesContent, updatedAt: new Date() },
        })
        .returning({ rulesContent: settingsTable.rulesContent });

    return { rules: result[0]!.rulesContent!, previous };
}

export async function getPrivacy(): Promise<string | null> {
    const result = await db.select({ privacyContent: settingsTable.privacyContent }).from(settingsTable).where(eq(settingsTable.id, 1));

    return result[0]?.privacyContent ?? null;
}

export async function setPrivacy(privacyContent: string): Promise<{ privacy: string; previous: string | null }> {
    const previous = await getPrivacy();
    const result = await db
        .insert(settingsTable)
        .values({ privacyContent, updatedAt: new Date() })
        .onConflictDoUpdate({
            target: settingsTable.id,
            set: { privacyContent, updatedAt: new Date() },
        })
        .returning({ privacyContent: settingsTable.privacyContent });

    return { privacy: result[0]!.privacyContent!, previous };
}

export async function addCwlApplication(data: {
    discordUserId: string;
    discordUsername: string;
    cocAccountName: string;
    cocAccountTag: string;
    cocAccountClan: string | null;
    preferenceNum: number;
    seasonId: number;
}) {
    const result = await db.insert(cwlApplicationTable).values(data).returning();
    return result[0]!;
}

const cwlApplicationColumns = {
    id: cwlApplicationTable.id,
    discordUserId: cwlApplicationTable.discordUserId,
    discordUsername: cwlApplicationTable.discordUsername,
    cocAccountName: cwlApplicationTable.cocAccountName,
    cocAccountTag: cwlApplicationTable.cocAccountTag,
    cocAccountClan: cwlApplicationTable.cocAccountClan,
    cocAccountWeight: sql<number>`coalesce(${cocAccountTable.warWeight}, 0)`,
    isExternal: sql<boolean>`coalesce(${cocAccountTable.isExternal}, false)`,
    seasonId: cwlApplicationTable.seasonId,
    seasonName: cwlSeasonTable.name,
    month: cwlSeasonTable.month,
    year: cwlSeasonTable.year,
    preferenceNum: cwlApplicationTable.preferenceNum,
    appliedAt: cwlApplicationTable.appliedAt,
    assignedTo: cwlApplicationTable.assignedTo,
};

/** For `cocAccountClan`, which can be a CWL clan or one we don't run. Needs `clanInfoTable` and `cwlClanInfoTable` joined on it. */
const accountClanColumns = {
    clanName: sql<
        string | null
    >`coalesce(${clanInfoTable.cocClanName}, ${cwlClanInfoTable.cocClanName}, case when ${cocAccountTable.clanTag} = ${cwlApplicationTable.cocAccountClan} then ${cocAccountTable.clanName} end)`,
    clanBadge: sql<
        string | null
    >`coalesce(${clanInfoTable.cocClanBadge}, ${cwlClanInfoTable.cocClanBadge}, case when ${cocAccountTable.clanTag} = ${cwlApplicationTable.cocAccountClan} then ${cocAccountTable.clanBadge} end)`,
};

export async function getUserCwlApplications(discordUserId: string) {
    const applications = await db
        .select(cwlApplicationColumns)
        .from(cwlApplicationTable)
        .leftJoin(cocAccountTable, eq(cocAccountTable.cocAccountTag, cwlApplicationTable.cocAccountTag))
        .leftJoin(cwlSeasonTable, eq(cwlSeasonTable.id, cwlApplicationTable.seasonId))
        .where(eq(cwlApplicationTable.discordUserId, discordUserId));

    return applications;
}

export async function getCwlClans() {
    const result = await db.select().from(cwlClanInfoTable);
    return Object.fromEntries(
        result.map((clan) => [
            clan.cocClanTag,
            {
                clanTag: clan.cocClanTag,
                clanName: clan.cocClanName,
                clanBadge: clan.cocClanBadge,
                clanLeague: clan.cocClanLeague,
                clanLeader: clan.cocClanLeader,
            },
        ]),
    );
}

export class MissingDiscordAccountError extends Error {
    constructor(discordUserId: string) {
        super(`Discord account ${discordUserId} is no longer linked`);
        this.name = "MissingDiscordAccountError";
    }
}

export class AccountLinkedElsewhereError extends Error {
    constructor(tag: string) {
        super(`${tag} is linked to another member`);
        this.name = "AccountLinkedElsewhereError";
    }
}

const containing = (text: string) => `%${text.replace(/[\\%_]/g, (ch) => `\\${ch}`)}%`;

type ClanApplicationStatus = (typeof clanApplicationStatusEnum.enumValues)[number];

export async function getClanApplications(opts: { status?: ClanApplicationStatus; search?: string; limit?: number; offset?: number } = {}) {
    const { status, search, limit = 50, offset = 0 } = opts;

    const whereClause = and(
        status && eq(clanApplicationTable.status, status),
        search
            ? or(
                  ilike(clanApplicationTable.cocAccountTag, containing(search)),
                  ilike(sql`${clanApplicationTable.cocAccountData}->>'name'`, containing(search)),
                  ilike(sql`${clanApplicationTable.cocAccountData}#>>'{clan,name}'`, containing(search)),
                  ilike(clanApplicationTable.discordUserId, containing(search)),
                  ilike(user.name, containing(search)),
              )
            : undefined,
    );

    const [rows, countResult] = await Promise.all([
        db
            .select({
                id: clanApplicationTable.id,
                cocAccountTag: clanApplicationTable.cocAccountTag,
                cocAccountData: clanApplicationTable.cocAccountData,
                discordUserId: clanApplicationTable.discordUserId,
                status: clanApplicationTable.status,
                createdAt: clanApplicationTable.createdAt,
                image: user.image,
                discordUsername: user.name,
                discordRole: user.role,
            })
            .from(clanApplicationTable)
            .leftJoin(account, eq(account.accountId, clanApplicationTable.discordUserId))
            .leftJoin(user, eq(user.id, account.userId))
            .where(whereClause)
            .orderBy(desc(clanApplicationTable.createdAt))
            .limit(limit)
            .offset(offset),
        db
            .select({ count: sql<number>`count(*)::int` })
            .from(clanApplicationTable)
            .leftJoin(account, eq(account.accountId, clanApplicationTable.discordUserId))
            .leftJoin(user, eq(user.id, account.userId))
            .where(whereClause),
    ]);

    return { applications: rows, total: countResult[0]?.count ?? 0 };
}

export async function deleteClanApplication(id: number) {
    const [deleted] = await db.delete(clanApplicationTable).where(eq(clanApplicationTable.id, id)).returning();
    return deleted ?? null;
}

export async function deleteUserRecords(userId: string) {
    const linked = await db
        .select({ id: account.accountId })
        .from(account)
        .where(and(eq(account.userId, userId), eq(account.providerId, "discord")));
    const discordIds = linked.map(({ id }) => id);
    await db.transaction(async (tx) => {
        await tx.delete(clanApplicationTable).where(inArray(clanApplicationTable.discordUserId, discordIds));
        await tx.delete(cwlBonusTable).where(inArray(cwlBonusTable.discordUserId, discordIds));
    });
}

export async function deleteAcceptedClanApplications() {
    const deleted = await db.delete(clanApplicationTable).where(eq(clanApplicationTable.status, "accepted")).returning({
        id: clanApplicationTable.id,
        cocAccountTag: clanApplicationTable.cocAccountTag,
        discordUserId: clanApplicationTable.discordUserId,
    });
    return deleted;
}

export async function updateClanApplicationStatus(id: number, status: ClanApplicationStatus) {
    return db.transaction(async (tx) => {
        const [existing] = await tx.select().from(clanApplicationTable).where(eq(clanApplicationTable.id, id)).for("update");
        if (!existing) return null;
        const effects: { userId: string | null; accountLinked: boolean; accountUnlinked: boolean; roleChange: { from: string; to: string } | null } =
            {
                userId: null,
                accountLinked: false,
                accountUnlinked: false,
                roleChange: null,
            };

        if (status === "accepted" && existing.status !== "accepted") {
            const [acct] = await tx
                .select({ userId: account.userId })
                .from(account)
                .where(and(eq(account.accountId, existing.discordUserId), eq(account.providerId, "discord")))
                .limit(1);

            if (!acct) {
                throw new MissingDiscordAccountError(existing.discordUserId);
            }

            effects.userId = acct.userId;
            const player = existing.cocAccountData as APIPlayer;
            const linked = await tx
                .insert(cocAccountTable)
                .values({
                    discordUserId: existing.discordUserId,
                    cocAccountTag: existing.cocAccountTag,
                    townHall: player.townHallLevel,
                    ...playerValues(player),
                })
                .onConflictDoNothing({ target: cocAccountTable.cocAccountTag })
                .returning({ id: cocAccountTable.id });
            effects.accountLinked = linked.length > 0;
            if (!effects.accountLinked) {
                const [holder] = await tx
                    .select({ discordUserId: cocAccountTable.discordUserId })
                    .from(cocAccountTable)
                    .where(eq(cocAccountTable.cocAccountTag, existing.cocAccountTag));
                if (holder?.discordUserId !== existing.discordUserId) throw new AccountLinkedElsewhereError(existing.cocAccountTag);
            }

            const promoted = await tx
                .update(user)
                .set({ role: "verified" })
                .where(and(eq(user.id, acct.userId), eq(user.role, "unverified")))
                .returning({ id: user.id });
            if (promoted.length) effects.roleChange = { from: "unverified", to: "verified" };
        } else if (existing.status === "accepted" && status !== "accepted") {
            const unlinked = await tx
                .delete(cocAccountTable)
                .where(and(eq(cocAccountTable.cocAccountTag, existing.cocAccountTag), eq(cocAccountTable.discordUserId, existing.discordUserId)))
                .returning({ id: cocAccountTable.id });
            effects.accountUnlinked = unlinked.length > 0;

            const [{ count } = { count: 0 }] = await tx
                .select({ count: sql<number>`count(*)::int` })
                .from(cocAccountTable)
                .where(eq(cocAccountTable.discordUserId, existing.discordUserId));

            if (count === 0) {
                const [acct] = await tx
                    .select({ userId: account.userId })
                    .from(account)
                    .where(and(eq(account.accountId, existing.discordUserId), eq(account.providerId, "discord")))
                    .limit(1);
                if (acct) {
                    effects.userId = acct.userId;
                    const demoted = await tx
                        .update(user)
                        .set({ role: "unverified" })
                        .where(and(eq(user.id, acct.userId), eq(user.role, "verified")))
                        .returning({ id: user.id });
                    if (demoted.length) effects.roleChange = { from: "verified", to: "unverified" };
                }
            }
        }

        const [updated] = await tx.update(clanApplicationTable).set({ status }).where(eq(clanApplicationTable.id, id)).returning();
        return updated ? { application: updated, previousStatus: existing.status, effects } : null;
    });
}

export async function getAllCwlApplications(opts: { seasonId?: number; assignedTo?: string | null; limit?: number; offset?: number } = {}) {
    let { seasonId } = opts;
    const { assignedTo, limit, offset } = opts;

    if (seasonId === undefined) {
        const settings = await getSettings();
        seasonId = settings?.currentCwlSeasonId ?? undefined;
    }
    if (seasonId === undefined) return { applications: [], total: 0, seasonId: null };

    const conditions = [eq(cwlApplicationTable.seasonId, seasonId)];
    if (assignedTo === null) conditions.push(sql`${cwlApplicationTable.assignedTo} IS NULL`);
    else if (assignedTo) conditions.push(eq(cwlApplicationTable.assignedTo, assignedTo));

    const whereClause = and(...conditions);

    let rowsQuery = db
        .select({
            ...cwlApplicationColumns,
            ...accountClanColumns,
            image: user.image,
            ownerRole: user.role,
            cocAccountId: sql<number>`${cocAccountTable.id}`,
            townHall: sql<number>`coalesce(${cocAccountTable.townHall}, 0)`,
        })
        .from(cwlApplicationTable)
        .leftJoin(cocAccountTable, eq(cocAccountTable.cocAccountTag, cwlApplicationTable.cocAccountTag))
        .leftJoin(clanInfoTable, eq(clanInfoTable.cocClanTag, cwlApplicationTable.cocAccountClan))
        .leftJoin(cwlClanInfoTable, eq(cwlClanInfoTable.cocClanTag, cwlApplicationTable.cocAccountClan))
        .leftJoin(cwlSeasonTable, eq(cwlSeasonTable.id, cwlApplicationTable.seasonId))
        .leftJoin(account, eq(account.accountId, cwlApplicationTable.discordUserId))
        .leftJoin(user, eq(user.id, account.userId))
        .where(whereClause)
        .orderBy(desc(cwlApplicationTable.appliedAt))
        .$dynamic();
    if (limit !== undefined) rowsQuery = rowsQuery.limit(limit);
    if (offset !== undefined) rowsQuery = rowsQuery.offset(offset);

    const [rows, countResult] = await Promise.all([
        rowsQuery,
        db
            .select({ count: sql<number>`count(*)::int` })
            .from(cwlApplicationTable)
            .where(whereClause),
    ]);

    return { applications: rows, total: countResult[0]?.count ?? 0, seasonId };
}

export async function getBonusData(seasonId?: number) {
    if (seasonId === undefined) {
        const settings = await getSettings();
        seasonId = settings?.currentCwlSeasonId ?? undefined;
    }
    if (seasonId === undefined) return { rows: [], total: 0, seasonId: null };

    const rows = await db
        .select({
            id: cwlApplicationTable.id,
            cocAccountId: sql<number>`${cocAccountTable.id}`,
            seasonId: cwlApplicationTable.seasonId,
            discordUserId: cwlApplicationTable.discordUserId,
            discordUsername: cwlApplicationTable.discordUsername,
            image: user.image,
            cocAccountName: cwlApplicationTable.cocAccountName,
            cocAccountTag: cwlApplicationTable.cocAccountTag,
            cocAccountClan: cwlApplicationTable.cocAccountClan,
            ...accountClanColumns,
            preferenceNum: cwlApplicationTable.preferenceNum,
            assignedTo: cwlApplicationTable.assignedTo,
            isExternal: sql<boolean>`coalesce(${cocAccountTable.isExternal}, false)`,
            warWeight: sql<number>`coalesce(${cocAccountTable.warWeight}, 0)`,
            currentClan: cocAccountTable.currentClan,
            townHall: sql<number>`coalesce(${cocAccountTable.townHall}, 0)`,
            totalDonated: sql<number>`coalesce(${cocAccountTable.totalDonated}, 0)`,
            totalReceived: sql<number>`coalesce(${cocAccountTable.totalReceived}, 0)`,
            clanGames: sql<number>`coalesce(${cocAccountTable.clanGames}, 0)`,
            capitalGoldLooted: sql<number>`coalesce(${cocAccountTable.capitalGoldLooted}, 0)`,
            capitalGoldContributed: sql<number>`coalesce(${cocAccountTable.capitalGoldContributed}, 0)`,
            activityScore: sql<number>`coalesce(${cocAccountTable.activityScore}, 0)`,
            ownerName: user.name,
            ownerImage: user.image,
            ownerRole: user.role,
        })
        .from(cwlApplicationTable)
        .leftJoin(cocAccountTable, eq(cocAccountTable.cocAccountTag, cwlApplicationTable.cocAccountTag))
        .leftJoin(clanInfoTable, eq(clanInfoTable.cocClanTag, cwlApplicationTable.cocAccountClan))
        .leftJoin(cwlClanInfoTable, eq(cwlClanInfoTable.cocClanTag, cwlApplicationTable.cocAccountClan))
        .leftJoin(account, eq(account.accountId, cwlApplicationTable.discordUserId))
        .leftJoin(user, eq(user.id, account.userId))
        .where(and(eq(cwlApplicationTable.seasonId, seasonId), eq(cocAccountTable.isExternal, false)))
        .orderBy(desc(cocAccountTable.warWeight), asc(cocAccountTable.id));

    const strikes = await strikesByUser([...new Set(rows.map((row) => row.discordUserId))]);
    return { rows: rows.map((row) => ({ ...row, strikes: strikes.get(row.discordUserId)?.total ?? 0 })), total: rows.length, seasonId };
}

export async function getCwlSeasons() {
    const seasons = await db
        .select()
        .from(cwlSeasonTable)
        .orderBy(desc(cwlSeasonTable.year), desc(sql`extract(month from to_date(${cwlSeasonTable.month}, 'Month'))`), desc(cwlSeasonTable.createdAt));
    return { seasons };
}

export async function getCwlSeasonsWithCounts() {
    const [{ seasons }, applications, bonuses] = await Promise.all([
        getCwlSeasons(),
        db.select({ id: cwlApplicationTable.seasonId, total: count() }).from(cwlApplicationTable).groupBy(cwlApplicationTable.seasonId),
        db.select({ id: cwlBonusTable.seasonId, total: count() }).from(cwlBonusTable).groupBy(cwlBonusTable.seasonId),
    ]);
    const applied = new Map(applications.map((row) => [row.id, row.total]));
    const awarded = new Map(bonuses.map((row) => [row.id, row.total]));
    return { seasons: seasons.map((s) => ({ ...s, applications: applied.get(s.id) ?? 0, bonuses: awarded.get(s.id) ?? 0 })) };
}

export class DuplicateSeasonNameError extends Error {
    constructor(name: string) {
        super(`Season "${name}" already exists`);
        this.name = "DuplicateSeasonNameError";
    }
}

export async function createCwlSeason(data: { name: string; month: string; year: number }) {
    const existing = await db.select({ id: cwlSeasonTable.id }).from(cwlSeasonTable).where(eq(cwlSeasonTable.name, data.name)).limit(1);
    if (existing.length > 0) throw new DuplicateSeasonNameError(data.name);
    const result = await db.insert(cwlSeasonTable).values(data).returning();
    return result[0]!;
}

export async function renameCwlSeason(id: number, name: string) {
    const existing = await db
        .select({ id: cwlSeasonTable.id })
        .from(cwlSeasonTable)
        .where(and(eq(cwlSeasonTable.name, name), sql`${cwlSeasonTable.id} != ${id}`))
        .limit(1);
    if (existing.length > 0) throw new DuplicateSeasonNameError(name);
    const previous = await db.select({ name: cwlSeasonTable.name }).from(cwlSeasonTable).where(eq(cwlSeasonTable.id, id)).limit(1);
    const result = await db.update(cwlSeasonTable).set({ name }).where(eq(cwlSeasonTable.id, id)).returning();
    const season = result[0] ?? null;
    return season ? { season, previousName: previous[0]?.name ?? null } : null;
}

export async function deleteCwlSeason(id: number) {
    const result = await db.delete(cwlSeasonTable).where(eq(cwlSeasonTable.id, id)).returning();
    return result[0] ?? null;
}

export async function getBonusLedger() {
    const bonuses = await db
        .select({
            discordUserId: cwlBonusTable.discordUserId,
            seasonId: cwlBonusTable.seasonId,
            cocAccountTag: cwlBonusTable.cocAccountTag,
        })
        .from(cwlBonusTable);
    return { bonuses };
}

export async function setUserSeasonBonus(data: { discordUserId: string; seasonId: number; cocAccountTag: string | null; selected: boolean }) {
    const { discordUserId, seasonId, cocAccountTag, selected } = data;
    const [previous] = await db
        .select({ cocAccountTag: cwlBonusTable.cocAccountTag })
        .from(cwlBonusTable)
        .where(and(eq(cwlBonusTable.discordUserId, discordUserId), eq(cwlBonusTable.seasonId, seasonId)));
    if (selected) {
        const result = await db
            .insert(cwlBonusTable)
            .values({ discordUserId, seasonId, cocAccountTag })
            .onConflictDoUpdate({
                target: [cwlBonusTable.discordUserId, cwlBonusTable.seasonId],
                set: { cocAccountTag },
            })
            .returning();
        return { bonus: result[0] ?? null, previous: previous ?? null };
    }
    const result = await db
        .delete(cwlBonusTable)
        .where(and(eq(cwlBonusTable.discordUserId, discordUserId), eq(cwlBonusTable.seasonId, seasonId)))
        .returning();
    return { bonus: result[0] ?? null, previous: previous ?? null };
}

export type CwlAttackDetail = {
    round: number;
    stars: number;
    destruction: number;
    position: number;
    defenderName: string;
    defenderTh: number;
    defenderPosition: number;
    firstOpenPosition: number | null;
};

// CWL wars report mapPosition with gaps (a 30v30 can run past #40), so re-rank to the 1..N order of the in-game map.
function mapRanks(members: { tag: string; mapPosition: number }[]) {
    const sorted = [...members].sort((a, b) => a.mapPosition - b.mapPosition);
    return new Map(sorted.map((m, i) => [m.tag.toUpperCase(), i + 1]));
}

export async function getCwlStats(seasonId?: number) {
    if (seasonId === undefined) {
        const settings = await getSettings();
        seasonId = settings?.currentCwlSeasonId ?? undefined;
    }

    const byTag = new Map<
        string,
        { tag: string; name: string; clanTag: string; attacks: number; stars: number; rounds: number[]; details: CwlAttackDetail[] }
    >();
    const ensure = (tag: string, name: string, clanTag: string) => {
        const key = tag.toUpperCase();
        let e = byTag.get(key);
        if (!e) {
            e = { tag: key, name, clanTag, attacks: 0, stars: 0, rounds: [], details: [] };
            byTag.set(key, e);
        }
        return e;
    };
    const clanRecords = new Map<string, { tag: string; endedRounds: number[]; wins: number; losses: number; ties: number }>();

    const clanRows =
        seasonId === undefined
            ? []
            : await db
                  .selectDistinct({ tag: cwlApplicationTable.assignedTo })
                  .from(cwlApplicationTable)
                  .where(and(eq(cwlApplicationTable.seasonId, seasonId), sql`${cwlApplicationTable.assignedTo} IS NOT NULL`));
    const clans = clanRows.map((c) => c.tag).filter((t): t is string => Boolean(t));

    await fetchEach(
        clans,
        async (tag) => {
            const clanTag = tag.toUpperCase();
            const record = { tag: clanTag, endedRounds: [] as number[], wins: 0, losses: 0, ties: 0 };
            let group;
            try {
                group = await cocClient.getCWLGroup(tag);
            } catch {
                return;
            }
            clanRecords.set(clanTag, record);
            await Promise.all(
                group.rounds.map(async (round, roundIdx) => {
                    for (const warTag of round.warTags) {
                        if (!warTag || warTag === "#0") continue;
                        let war;
                        try {
                            war = await cocClient.getCWLWar(warTag);
                        } catch {
                            continue;
                        }
                        const isClan = war.clan.tag.toUpperCase() === clanTag;
                        const isOpponent = war.opponent.tag.toUpperCase() === clanTag;
                        if (!isClan && !isOpponent) continue;
                        const side = isClan ? war.clan : war.opponent;
                        const enemy = isClan ? war.opponent : war.clan;
                        const enemyByTag = new Map(enemy.members.map((m) => [m.tag.toUpperCase(), m]));
                        const sideRank = mapRanks(side.members);
                        const enemyRank = mapRanks(enemy.members);
                        const sideAttacks = side.members.flatMap((m) => m.attacks ?? []);
                        const firstOpenBefore = (order: number) => {
                            const hit = new Set(sideAttacks.filter((a) => a.order < order).map((a) => enemyRank.get(a.defenderTag.toUpperCase())));
                            for (let rank = 1; rank <= enemy.members.length; rank++) if (!hit.has(rank)) return rank;
                            return null;
                        };
                        const ended = war.state === "warEnded";
                        if (ended) {
                            record.endedRounds.push(roundIdx + 1);
                            const diff = side.stars - enemy.stars || side.destructionPercentage - enemy.destructionPercentage;
                            if (diff > 0) record.wins += 1;
                            else if (diff < 0) record.losses += 1;
                            else record.ties += 1;
                        }
                        for (const m of side.members) {
                            const entry = ensure(m.tag, m.name, clanTag);
                            if (ended) entry.rounds.push(roundIdx + 1);
                            for (const atk of m.attacks ?? []) {
                                const def = enemyByTag.get(atk.defenderTag.toUpperCase());
                                entry.attacks += 1;
                                entry.stars += atk.stars;
                                entry.details.push({
                                    round: roundIdx + 1,
                                    stars: atk.stars,
                                    destruction: atk.destructionPercentage,
                                    position: sideRank.get(m.tag.toUpperCase()) ?? 0,
                                    defenderName: def?.name ?? atk.defenderTag,
                                    defenderTh: def?.townhallLevel ?? 0,
                                    defenderPosition: enemyRank.get(atk.defenderTag.toUpperCase()) ?? 0,
                                    firstOpenPosition: firstOpenBefore(atk.order),
                                });
                            }
                        }
                        break;
                    }
                }),
            );
        },
        5,
    );

    const stats = [...byTag.values()].map((e) => ({
        ...e,
        rounds: e.rounds.sort((a, b) => a - b),
        details: e.details.sort((a, b) => a.round - b.round),
    }));
    const records = [...clanRecords.values()].map((c) => ({ ...c, endedRounds: c.endedRounds.sort((a, b) => a - b) }));
    return { stats, clans: records };
}

export async function assignCwlApplication(id: number, clanTag: string | null) {
    const changed = await db.transaction(async (tx) => {
        const [before] = await tx
            .select({ assignedTo: cwlApplicationTable.assignedTo })
            .from(cwlApplicationTable)
            .where(eq(cwlApplicationTable.id, id))
            .for("update");
        if (!before) return null;
        const [row] = await tx.update(cwlApplicationTable).set({ assignedTo: clanTag }).where(eq(cwlApplicationTable.id, id)).returning();
        return { row: row!, previousAssignedTo: before.assignedTo };
    });
    if (!changed) return null;
    const { row, previousAssignedTo } = changed;
    const [acc] = await db
        .select({ warWeight: cocAccountTable.warWeight, isExternal: cocAccountTable.isExternal, image: user.image })
        .from(cocAccountTable)
        .leftJoin(account, eq(account.accountId, cocAccountTable.discordUserId))
        .leftJoin(user, eq(user.id, account.userId))
        .where(eq(cocAccountTable.cocAccountTag, row.cocAccountTag))
        .limit(1);
    return {
        application: { ...row, cocAccountWeight: acc?.warWeight ?? 0, isExternal: acc?.isExternal ?? false, image: acc?.image ?? null },
        previousAssignedTo,
    };
}

export async function assignCwlApplicationsBulk(ids: number[], clanTag: string | null) {
    if (ids.length === 0) return { count: 0, rows: [] };
    return db.transaction(async (tx) => {
        const before = await tx
            .select({
                id: cwlApplicationTable.id,
                assignedTo: cwlApplicationTable.assignedTo,
                cocAccountTag: cwlApplicationTable.cocAccountTag,
                cocAccountName: cwlApplicationTable.cocAccountName,
                discordUserId: cwlApplicationTable.discordUserId,
            })
            .from(cwlApplicationTable)
            .where(inArray(cwlApplicationTable.id, ids))
            .for("update");
        if (before.length === 0) return { count: 0, rows: [] };
        await tx.update(cwlApplicationTable).set({ assignedTo: clanTag }).where(inArray(cwlApplicationTable.id, ids));
        return { count: before.length, rows: before };
    });
}

/** Checked inside the delete, so an admin placing it at the same moment wins. */
export async function withdrawCwlApplication(id: number, discordUserId: string, seasonId: number) {
    const [withdrawn] = await db
        .delete(cwlApplicationTable)
        .where(
            and(
                eq(cwlApplicationTable.id, id),
                eq(cwlApplicationTable.discordUserId, discordUserId),
                eq(cwlApplicationTable.seasonId, seasonId),
                isNull(cwlApplicationTable.assignedTo),
            ),
        )
        .returning();
    return withdrawn ?? null;
}

export async function deleteCwlApplicationsBulk(ids: number[]) {
    if (ids.length === 0) return { count: 0, rows: [] };
    const rows = await db.delete(cwlApplicationTable).where(inArray(cwlApplicationTable.id, ids)).returning();
    return { count: rows.length, rows };
}

export async function getSettings() {
    const result = await db.select().from(settingsTable).orderBy(desc(settingsTable.updatedAt)).limit(1);
    return result[0] ?? null;
}

export async function updateSettings(values: {
    applicationsEnabled?: boolean;
    cwlEnabled?: boolean;
    siteMaintenanceMode?: boolean;
    guildId?: string | null;
    currentCwlSeasonId?: number | null;
}) {
    const previous = await getSettings();
    const result = await db
        .insert(settingsTable)
        .values({ ...values, updatedAt: new Date() })
        .onConflictDoUpdate({
            target: settingsTable.id,
            set: { ...values, updatedAt: new Date() },
        })
        .returning();
    return { settings: result[0]!, previous };
}

export async function getCwlPingSettings() {
    const result = await db
        .select({
            id: settingsTable.id,
            enabled: settingsTable.cwlPingEnabled,
            channelId: settingsTable.cwlPingChannelId,
            intervalMinutes: settingsTable.cwlPingIntervalMinutes,
            lastRunAt: settingsTable.cwlPingLastRunAt,
            lastRunSummary: settingsTable.cwlPingLastRunSummary,
        })
        .from(settingsTable)
        .limit(1);
    return result[0] ?? null;
}

export async function updateCwlPingSettings(values: { enabled?: boolean; channelId?: string | null; intervalMinutes?: number }) {
    const previous = await getCwlPingSettings();
    const columns = {
        ...(values.enabled !== undefined ? { cwlPingEnabled: values.enabled } : {}),
        ...(values.channelId !== undefined ? { cwlPingChannelId: values.channelId } : {}),
        ...(values.intervalMinutes !== undefined ? { cwlPingIntervalMinutes: values.intervalMinutes } : {}),
    };
    const result = await db
        .insert(settingsTable)
        .values({ ...columns, updatedAt: new Date() })
        .onConflictDoUpdate({
            target: settingsTable.id,
            set: { ...columns, updatedAt: new Date() },
        })
        .returning({
            id: settingsTable.id,
            enabled: settingsTable.cwlPingEnabled,
            channelId: settingsTable.cwlPingChannelId,
            intervalMinutes: settingsTable.cwlPingIntervalMinutes,
            lastRunAt: settingsTable.cwlPingLastRunAt,
            lastRunSummary: settingsTable.cwlPingLastRunSummary,
        });
    return { settings: result[0]!, previous };
}

// Must not bump `updatedAt`, or the settings page's dirty-check would race this background job.
export async function recordCwlPingRun(summary: { ranAt: Date; summary: string }) {
    await db.update(settingsTable).set({ cwlPingLastRunAt: summary.ranAt, cwlPingLastRunSummary: summary.summary }).where(eq(settingsTable.id, 1));
}

export async function getAllClans() {
    return db.select().from(clanInfoTable).orderBy(clanInfoTable.cocClanCode);
}

export async function createClan(values: typeof clanInfoTable.$inferInsert) {
    const result = await db.insert(clanInfoTable).values(values).returning();
    return result[0]!;
}

export async function updateClan(id: number, values: Partial<typeof clanInfoTable.$inferInsert>) {
    return db.transaction(async (tx) => {
        const [before] = await tx.select().from(clanInfoTable).where(eq(clanInfoTable.id, id)).for("update");
        if (!before) return null;
        const [clan] = await tx.update(clanInfoTable).set(values).where(eq(clanInfoTable.id, id)).returning();
        return { clan: clan!, before };
    });
}

export async function deleteClan(id: number) {
    const result = await db.delete(clanInfoTable).where(eq(clanInfoTable.id, id)).returning();
    return result[0] ?? null;
}

export async function getAllCwlClans() {
    return db.select().from(cwlClanInfoTable).orderBy(cwlClanInfoTable.cocClanTag);
}

export async function getCwlClanBoard() {
    const season = await resolveSeason();
    const [clans, placed] = await Promise.all([
        db
            .select({ clan: cwlClanInfoTable, name: user.name, image: user.image, role: user.role, discordId: account.accountId })
            .from(cwlClanInfoTable)
            .leftJoin(cocAccountTable, eq(cocAccountTable.cocAccountTag, cwlClanInfoTable.cocClanLeaderTag))
            .leftJoin(account, and(eq(account.accountId, cocAccountTable.discordUserId), eq(account.providerId, "discord")))
            .leftJoin(user, eq(user.id, account.userId))
            .orderBy(cwlClanInfoTable.cocClanTag),
        season
            ? db
                  .select({
                      tag: cwlApplicationTable.assignedTo,
                      townHall: sql<number>`coalesce(${cocAccountTable.townHall}, 0)`,
                      count: sql<number>`count(*)::int`,
                  })
                  .from(cwlApplicationTable)
                  .leftJoin(cocAccountTable, eq(cocAccountTable.cocAccountTag, cwlApplicationTable.cocAccountTag))
                  .where(and(eq(cwlApplicationTable.seasonId, season.id), isNotNull(cwlApplicationTable.assignedTo)))
                  .groupBy(cwlApplicationTable.assignedTo, sql`coalesce(${cocAccountTable.townHall}, 0)`)
                  .orderBy(desc(sql`coalesce(${cocAccountTable.townHall}, 0)`))
            : [],
    ]);
    const byClan = Map.groupBy(placed, (row) => row.tag);
    return {
        seasonName: season?.name ?? null,
        clans: clans.map(({ clan, name, image, role, discordId }) => ({
            ...clan,
            leader: name ? { name, image, role, discordId } : null,
            townHalls: (byClan.get(clan.cocClanTag) ?? []).map(({ townHall, count }) => ({ townHall, count })),
        })),
    };
}

export async function createCwlClan(values: typeof cwlClanInfoTable.$inferInsert) {
    const result = await db.insert(cwlClanInfoTable).values(values).returning();
    return result[0]!;
}

export async function updateCwlClan(clanTag: string, values: Partial<typeof cwlClanInfoTable.$inferInsert>) {
    const result = await db.update(cwlClanInfoTable).set(values).where(eq(cwlClanInfoTable.cocClanTag, clanTag)).returning();
    return result[0] ?? null;
}

export async function deleteCwlClan(clanTag: string) {
    const result = await db.delete(cwlClanInfoTable).where(eq(cwlClanInfoTable.cocClanTag, clanTag)).returning();
    return result[0] ?? null;
}

export async function getCocAccountsForUser(userId: string) {
    const discordId = await getDiscordAccountId(userId);
    if (!discordId) return [];
    return db.select().from(cocAccountTable).where(eq(cocAccountTable.discordUserId, discordId));
}

export async function getAllCocAccounts(
    opts: { search?: string; tags?: string[]; limit?: number; offset?: number; sortBy?: string; sortDir?: "asc" | "desc" } = {},
) {
    const { search, tags, limit = 50, offset = 0, sortBy, sortDir = "asc" } = opts;

    const sortColumns = {
        ownerName: user.name,
        cocAccountTag: sql`coalesce(${cocAccountTable.playerName}, ${cocAccountTable.cocAccountTag})`,
        discordUserId: cocAccountTable.discordUserId,
        warWeight: cocAccountTable.warWeight,
        isExternal: cocAccountTable.isExternal,
        currentClan: cocAccountTable.currentClan,
        townHall: cocAccountTable.townHall,
        totalDonated: cocAccountTable.totalDonated,
        totalReceived: cocAccountTable.totalReceived,
        clanGames: cocAccountTable.clanGames,
        capitalGoldLooted: cocAccountTable.capitalGoldLooted,
        capitalGoldContributed: cocAccountTable.capitalGoldContributed,
        activityScore: cocAccountTable.activityScore,
    } as const;
    const sortColumn = sortBy && sortBy in sortColumns ? sortColumns[sortBy as keyof typeof sortColumns] : null;
    const primaryOrder = sortColumn ? (sortDir === "asc" ? asc(sortColumn) : desc(sortColumn)) : desc(cocAccountTable.warWeight);
    // Tiebreak on id, or rows with equal sort values swap places between fetches.
    const orderBy = [primaryOrder, asc(cocAccountTable.id)];

    const whereClause = and(
        tags && inArray(savedGameTag(cocAccountTable.cocAccountTag), tags.map(gameTag)),
        search
            ? or(
                  ilike(cocAccountTable.cocAccountTag, containing(search)),
                  ilike(cocAccountTable.playerName, containing(search)),
                  ilike(cocAccountTable.discordUserId, containing(search)),
                  ilike(user.name, containing(search)),
              )
            : undefined,
    );

    const [rows, countResult] = await Promise.all([
        db
            .select({
                id: cocAccountTable.id,
                discordUserId: cocAccountTable.discordUserId,
                cocAccountTag: cocAccountTable.cocAccountTag,
                warWeight: cocAccountTable.warWeight,
                isExternal: cocAccountTable.isExternal,
                name: cocAccountTable.playerName,
                currentClan: cocAccountTable.currentClan,
                currentClanBadge: sql<string | null>`(
                    select ${clanInfoTable.cocClanBadge} from ${clanInfoTable}
                    where ${cocAccountTable.currentClan} in (${clanInfoTable.cocClanName}, ${clanInfoTable.cocClanCode}, ${clanInfoTable.cocClanTag})
                    limit 1
                )`,
                townHall: cocAccountTable.townHall,
                totalDonated: cocAccountTable.totalDonated,
                totalReceived: cocAccountTable.totalReceived,
                clanGames: cocAccountTable.clanGames,
                capitalGoldLooted: cocAccountTable.capitalGoldLooted,
                capitalGoldContributed: cocAccountTable.capitalGoldContributed,
                activityScore: cocAccountTable.activityScore,
                ownerUserId: account.userId,
                ownerName: user.name,
                ownerImage: user.image,
                ownerRole: user.role,
            })
            .from(cocAccountTable)
            .leftJoin(account, eq(account.accountId, cocAccountTable.discordUserId))
            .leftJoin(user, eq(user.id, account.userId))
            .where(whereClause)
            .orderBy(...orderBy)
            .limit(limit)
            .offset(offset),
        db
            .select({ count: sql<number>`count(*)::int` })
            .from(cocAccountTable)
            .leftJoin(account, eq(account.accountId, cocAccountTable.discordUserId))
            .leftJoin(user, eq(user.id, account.userId))
            .where(whereClause),
    ]);

    return { accounts: rows, total: countResult[0]?.count ?? 0 };
}

export type CocAccountSheetStats = {
    cocAccountTag: string;
    currentClan: string | null;
    townHall: number;
    totalDonated: number;
    totalReceived: number;
    clanGames: number;
    capitalGoldLooted: number;
    capitalGoldContributed: number;
    activityScore: number;
};

const normalizeCocTag = (tag: string) => {
    const t = tag.trim().toUpperCase().replace(/\s+/g, "");
    return t.startsWith("#") ? t : `#${t}`;
};

export const SHEET_STAT_FIELDS = [
    "currentClan",
    "townHall",
    "totalDonated",
    "totalReceived",
    "clanGames",
    "capitalGoldLooted",
    "capitalGoldContributed",
    "activityScore",
] as const;

export async function syncCocAccountStats(rows: CocAccountSheetStats[]) {
    const existing = await db
        .select({ ...getTableColumns(cocAccountTable), ownerName: user.name })
        .from(cocAccountTable)
        .leftJoin(account, eq(account.accountId, cocAccountTable.discordUserId))
        .leftJoin(user, eq(user.id, account.userId));
    const accByTag = new Map(existing.map((a) => [normalizeCocTag(a.cocAccountTag), a]));

    const changed: { before: (typeof existing)[number]; row: CocAccountSheetStats }[] = [];
    const matchedIds = new Set<number>();
    const notFound: string[] = [];
    for (const row of rows) {
        const acc = accByTag.get(normalizeCocTag(row.cocAccountTag));
        if (!acc) notFound.push(row.cocAccountTag);
        else {
            row.townHall = Math.max(row.townHall, acc.townHall);
            matchedIds.add(acc.id);
            if (SHEET_STAT_FIELDS.some((f) => acc[f] !== row[f])) changed.push({ before: acc, row });
        }
    }

    if (changed.length > 0) {
        const { name: tableName } = getTableConfig(cocAccountTable);
        const columns = SHEET_STAT_FIELDS.map((field) => ({ field, ...cocAccountTable[field] }));
        const named = (name: string) => sql.identifier(name);
        await db.execute(sql`
            update ${named(tableName)} as t
            set ${sql.join(
                columns.map((c) => sql`${named(c.name)} = v.${named(c.name)}`),
                sql`, `,
            )}
            from unnest(
                ${sql.param(changed.map(({ before }) => before.id))}::int[],
                ${sql.join(
                    columns.map(
                        (c) => sql`${sql.param(changed.map(({ row }) => row[c.field]))}::${sql.raw(c.field === "currentClan" ? "text" : "int")}[]`,
                    ),
                    sql`, `,
                )}
            ) as v(id, ${sql.join(
                columns.map((c) => named(c.name)),
                sql`, `,
            )})
            where t.id = v.id
        `);
    }

    const notInSheet = existing.filter((a) => !matchedIds.has(a.id)).map((a) => ({ cocAccountTag: a.cocAccountTag, ownerName: a.ownerName }));

    return { updated: matchedIds.size, changed, notFound, notInSheet };
}

export type CocAccountWarWeightRow = { cocAccountTag: string; warWeight: number };

export async function syncCocAccountWarWeights(rows: CocAccountWarWeightRow[]) {
    const existing = await db
        .select({
            id: cocAccountTable.id,
            cocAccountTag: cocAccountTable.cocAccountTag,
            discordUserId: cocAccountTable.discordUserId,
            isExternal: cocAccountTable.isExternal,
            warWeight: cocAccountTable.warWeight,
            ownerName: user.name,
        })
        .from(cocAccountTable)
        .leftJoin(account, eq(account.accountId, cocAccountTable.discordUserId))
        .leftJoin(user, eq(user.id, account.userId));
    const accByTag = new Map(existing.map((a) => [normalizeCocTag(a.cocAccountTag), a]));

    const weightById = new Map<number, number>();
    const changed: { before: (typeof existing)[number]; warWeight: number }[] = [];
    for (const row of rows) {
        const acc = accByTag.get(normalizeCocTag(row.cocAccountTag));
        if (!acc) continue;
        weightById.set(acc.id, row.warWeight);
        if (acc.warWeight !== row.warWeight) changed.push({ before: acc, warWeight: row.warWeight });
    }

    if (changed.length > 0) {
        await db.execute(sql`
            update ${cocAccountTable} set war_weight = v.weight
            from unnest(${sql.param(changed.map(({ before }) => before.id))}::int[], ${sql.param(changed.map((c) => c.warWeight))}::int[]) as v(id, weight)
            where ${cocAccountTable.id} = v.id
        `);
    }

    const notInFwa = existing
        .filter((a) => !a.isExternal && !weightById.has(a.id))
        .map((a) => ({ cocAccountTag: a.cocAccountTag, ownerName: a.ownerName }));

    return { updated: weightById.size, changed, notInFwa };
}

export async function getAdminUsers(
    opts: {
        id?: string;
        search?: string;
        limit?: number;
        offset?: number;
        sortBy?: string;
        sortDirection?: "asc" | "desc";
        role?: string;
        apiAccess?: boolean;
        banned?: boolean;
        inServer?: boolean;
        /** Discord IDs of everyone in the server, or `null` when that isn't known. */
        memberIds?: string[] | null;
        includeEmail?: boolean;
    } = {},
) {
    const {
        id,
        search,
        limit = 50,
        offset = 0,
        sortBy,
        sortDirection = "asc",
        role,
        apiAccess,
        banned,
        inServer,
        memberIds = null,
        includeEmail = false,
    } = opts;

    const sortColumns = {
        name: user.name,
        role: user.role,
        createdAt: user.createdAt,
    } as const;
    const sortColumn = sortBy && sortBy in sortColumns ? sortColumns[sortBy as keyof typeof sortColumns] : user.createdAt;
    const orderBy = sortDirection === "desc" ? desc(sortColumn) : asc(sortColumn);

    const discordJoin = and(eq(account.userId, user.id), eq(account.providerId, "discord"));

    const searchClause = and(
        id ? eq(user.id, id) : undefined,
        search ? or(ilike(user.name, containing(search)), ilike(account.accountId, containing(search))) : undefined,
    );
    const roleClause = role ? (role === "unverified" ? or(eq(user.role, "unverified"), isNull(user.role)) : eq(user.role, role)) : undefined;
    // `is not true` rather than `= false`: users whose column was never set still count as lacking access.
    const apiAccessClause = apiAccess === undefined ? undefined : apiAccess ? eq(user.apiAccess, true) : sql`${user.apiAccess} is not true`;
    const bannedClause = banned === undefined ? undefined : banned ? eq(user.banned, true) : sql`${user.banned} is not true`;
    const isMember = memberIds
        ? sql<boolean>`coalesce(${account.accountId} = any(${sql.param(memberIds)}::text[]), false)`
        : sql<null>`null::boolean`;
    const inServerClause = inServer === undefined ? undefined : sql`${isMember} = ${inServer}`;
    const whereClause = and(searchClause, roleClause, apiAccessClause, bannedClause, inServerClause);

    const roleExpr = sql<string>`coalesce(${user.role}, 'unverified')`;

    // Not `user.updatedAt`, which any write to the row bumps. Without `.mapWith` the timestamp parses as local instead of UTC.
    const lastActiveAt =
        sql<Date | null>`greatest(${user.lastActiveAt}, (select max(${session.updatedAt}) from ${session} where ${session.userId} = ${user.id}))`.mapWith(
            session.updatedAt,
        );

    const { email: emailColumn, emailVerified: emailVerifiedColumn, ...userColumns } = getTableColumns(user);
    const selection = { ...userColumns, discordId: account.accountId, inServer: isMember, lastActiveAt };

    const [rows, countResult, roleCountRows, flagCounts] = await Promise.all([
        db
            .select(includeEmail ? { ...selection, email: emailColumn, emailVerified: emailVerifiedColumn } : selection)
            .from(user)
            .leftJoin(account, discordJoin)
            .where(whereClause)
            .orderBy(orderBy, asc(user.id))
            .limit(limit)
            .offset(offset),
        db
            .select({ count: sql<number>`count(*)::int` })
            .from(user)
            .leftJoin(account, discordJoin)
            .where(whereClause),
        db
            .select({ role: roleExpr, count: sql<number>`count(*)::int` })
            .from(user)
            .leftJoin(account, discordJoin)
            .where(searchClause)
            .groupBy(roleExpr),
        db
            .select({
                granted: sql<number>`(count(*) filter (where ${user.apiAccess} = true))::int`,
                none: sql<number>`(count(*) filter (where ${user.apiAccess} is not true))::int`,
                banned: sql<number>`(count(*) filter (where ${user.banned} = true))::int`,
                inServer: sql<number>`(count(*) filter (where ${isMember}))::int`,
                notInServer: sql<number>`(count(*) filter (where not ${isMember}))::int`,
            })
            .from(user)
            .leftJoin(account, discordJoin)
            .where(searchClause),
    ]);

    const discordIds = rows.flatMap((row) => row.discordId ?? []);
    const [accounts, strikes] = await Promise.all([
        db
            .select({
                discordUserId: cocAccountTable.discordUserId,
                tag: cocAccountTable.cocAccountTag,
                name: cocAccountTable.playerName,
                townHall: cocAccountTable.townHall,
                isExternal: cocAccountTable.isExternal,
                clanName: sql<
                    string | null
                >`coalesce(${cocAccountTable.clanName}, case when ${cocAccountTable.seenAt} is null then ${cocAccountTable.currentClan} end)`,
                clanBadge: cocAccountTable.clanBadge,
                seen: sql<boolean>`${cocAccountTable.seenAt} is not null`,
            })
            .from(cocAccountTable)
            .where(inArray(cocAccountTable.discordUserId, discordIds))
            .orderBy(desc(cocAccountTable.townHall), asc(cocAccountTable.id)),
        strikesByUser(discordIds),
    ]);
    const accountsOf = Map.groupBy(accounts, (a) => a.discordUserId);

    const roleCounts = Object.fromEntries(roleCountRows.map((r) => [r.role, r.count]));
    return {
        users: rows.map((row) => ({
            ...row,
            accounts: (accountsOf.get(row.discordId ?? "") ?? []).map(({ discordUserId: _, clanName, clanBadge, ...a }) => ({
                ...a,
                clan: clanName ? { name: clanName, badge: clanBadge } : null,
            })),
            strikes: strikes.get(row.discordId ?? "") ?? { total: 0, atLimit: false },
        })),
        total: countResult[0]?.count ?? 0,
        roleCounts,
        apiAccessCounts: { granted: flagCounts[0]?.granted ?? 0, none: flagCounts[0]?.none ?? 0 },
        bannedCount: flagCounts[0]?.banned ?? 0,
        serverCounts: memberIds && { in: flagCounts[0]?.inServer ?? 0, out: flagCounts[0]?.notInServer ?? 0 },
    };
}

async function updateCocAccountWithBefore(id: number, values: Partial<typeof cocAccountTable.$inferInsert>) {
    return db.transaction(async (tx) => {
        const [before] = await tx.select().from(cocAccountTable).where(eq(cocAccountTable.id, id)).for("update");
        if (!before) return null;
        const [account] = await tx.update(cocAccountTable).set(values).where(eq(cocAccountTable.id, id)).returning();
        return { account: account!, before };
    });
}

export async function updateCocAccountWarWeight(id: number, warWeight: number) {
    return updateCocAccountWithBefore(id, { warWeight });
}

export async function updateCocAccountExternal(id: number, isExternal: boolean) {
    return updateCocAccountWithBefore(id, { isExternal });
}

export type CocAccountStatsUpdate = Partial<{
    currentClan: string | null;
    totalDonated: number;
    totalReceived: number;
    clanGames: number;
    capitalGoldLooted: number;
    capitalGoldContributed: number;
    activityScore: number;
}>;
export async function updateCocAccountStats(id: number, values: CocAccountStatsUpdate) {
    return updateCocAccountWithBefore(id, values);
}

// Cascades to that tag's CWL applications.
export async function deleteCocAccount(id: number) {
    const result = await db.delete(cocAccountTable).where(eq(cocAccountTable.id, id)).returning();
    return result[0] ?? null;
}

export async function deleteCocAccountsBulk(ids: number[]) {
    if (ids.length === 0) return { count: 0, accounts: [] as (typeof cocAccountTable.$inferSelect)[] };
    const deleted = await db.delete(cocAccountTable).where(inArray(cocAccountTable.id, ids)).returning();
    return { count: deleted.length, accounts: deleted };
}

export async function setUserCocAccountExternal(id: number, discordUserId: string) {
    return db.transaction(async (tx) => {
        const owned = and(eq(cocAccountTable.id, id), eq(cocAccountTable.discordUserId, discordUserId));
        const [before] = await tx.select().from(cocAccountTable).where(owned).for("update");
        if (!before) return null;
        const [account] = await tx.update(cocAccountTable).set({ isExternal: true }).where(owned).returning();
        return { account: account!, before };
    });
}

type AuditLogFilters = {
    actorId?: string;
    involvingUserId?: string;
    action?: string;
    targetType?: string;
    targetId?: string;
    source?: string;
    q?: string;
    before?: Date;
    after?: Date;
};

// `subjects @> [...]` containment, so the GIN index serves it.
function involvesUsers(userIds: string[]) {
    return or(
        inArray(auditLogTable.actorId, userIds),
        and(eq(auditLogTable.targetType, "user"), inArray(auditLogTable.targetId, userIds)),
        ...userIds.map((id) => sql`${auditLogTable.subjects} @> ${JSON.stringify([{ type: "user", id }])}::jsonb`),
    );
}

const SEARCH_MATCH_LIMIT = 25;

async function auditLogWhere(f: AuditLogFilters) {
    const conditions = [];
    if (f.actorId) conditions.push(eq(auditLogTable.actorId, f.actorId));
    if (f.involvingUserId) conditions.push(involvesUsers([f.involvingUserId]));
    if (f.action) conditions.push(eq(auditLogTable.action, f.action));
    if (f.targetType) conditions.push(eq(auditLogTable.targetType, f.targetType));
    if (f.targetId) conditions.push(eq(auditLogTable.targetId, f.targetId));
    if (f.source) conditions.push(eq(auditLogTable.source, f.source));
    if (f.after) conditions.push(gte(auditLogTable.createdAt, f.after));
    if (f.before) conditions.push(lte(auditLogTable.createdAt, f.before));
    if (f.q) {
        const pattern = containing(f.q);
        const [users, clans, cwlClans, accounts] = await Promise.all([
            db
                .selectDistinct({ id: user.id })
                .from(user)
                .leftJoin(account, and(eq(account.userId, user.id), eq(account.providerId, "discord")))
                .where(or(ilike(user.name, pattern), ilike(account.accountId, pattern), eq(user.id, f.q)))
                .limit(SEARCH_MATCH_LIMIT),
            db
                .select({ id: clanInfoTable.cocClanTag })
                .from(clanInfoTable)
                .where(or(ilike(clanInfoTable.cocClanName, pattern), ilike(clanInfoTable.cocClanCode, pattern)))
                .limit(SEARCH_MATCH_LIMIT),
            db
                .select({ id: cwlClanInfoTable.cocClanTag })
                .from(cwlClanInfoTable)
                .where(ilike(cwlClanInfoTable.cocClanName, pattern))
                .limit(SEARCH_MATCH_LIMIT),
            db
                .selectDistinct({ id: cwlApplicationTable.cocAccountTag })
                .from(cwlApplicationTable)
                .where(ilike(cwlApplicationTable.cocAccountName, pattern))
                .limit(SEARCH_MATCH_LIMIT),
        ]);
        const contains = (type: string, rows: { id: string }[]) =>
            rows.map((r) => sql`${auditLogTable.subjects} @> ${JSON.stringify([{ type, id: r.id }])}::jsonb`);
        conditions.push(
            or(
                ilike(auditLogTable.targetId, pattern),
                sql`${auditLogTable.subjects}::text ilike ${pattern}`,
                eq(auditLogTable.apiKeyId, f.q),
                ilike(auditLogTable.apiKeyName, pattern),
                ...(users.length ? [involvesUsers(users.map((u) => u.id))] : []),
                ...contains("clan", clans),
                ...contains("cwl_clan", cwlClans),
                ...contains("coc_account", accounts),
            ),
        );
    }
    return conditions.length ? and(...conditions) : undefined;
}

export type AuditLogRow = typeof auditLogTable.$inferSelect;

type AuditRefLike = { type?: string; ref?: string; id?: string | null; discordId?: string | null };

async function resolveAuditRefs(rows: AuditLogRow[]) {
    const want: Record<string, Set<string>> = {};
    const discordIds = new Set<string>();
    const add = (type: string | undefined, id: string | null | undefined) => {
        if (!type || !id) return;
        (want[type] ??= new Set()).add(id);
    };
    const addEntity = (e: AuditRefLike | null | undefined) => {
        if (!e) return;
        if (e.type === "user" && !e.id && e.discordId) discordIds.add(e.discordId);
        else add(e.type, e.id);
    };
    const addChanges = (changes: unknown) => {
        for (const ch of (changes ?? []) as { before?: unknown; after?: unknown }[]) {
            for (const v of [ch.before, ch.after]) {
                if (v && typeof v === "object" && !Array.isArray(v)) {
                    const r = v as AuditRefLike;
                    add(r.ref, r.id);
                }
            }
        }
    };
    for (const r of rows) {
        add("user", r.actorId);
        add("api_key", r.apiKeyId);
        if (r.targetType === "user") add("user", r.targetId);
        const impersonatorId = r.context?.impersonatorId;
        if (typeof impersonatorId === "string") add("user", impersonatorId);
        for (const e of (r.subjects ?? []) as AuditRefLike[]) addEntity(e);
        addChanges(r.changes);
        for (const i of (r.items ?? []) as { entity?: AuditRefLike; owner?: AuditRefLike; changes?: unknown }[]) {
            addEntity(i.entity);
            addEntity(i.owner);
            addChanges(i.changes);
        }
    }

    const ids = (type: string) => [...(want[type] ?? [])];
    const userIds = ids("user");
    const tags = ids("coc_account");
    const clanTags = ids("clan");
    const cwlClanTags = ids("cwl_clan");
    const seasonIds = ids("cwl_season").map(Number).filter(Number.isInteger);
    const keyIds = ids("api_key");

    const userMatch = [
        ...(userIds.length ? [inArray(user.id, userIds)] : []),
        ...(discordIds.size ? [inArray(account.accountId, [...discordIds])] : []),
    ];
    const [users, accounts, cwlNames, appNames, clans, cwlClans, seasons, apiKeys] = await Promise.all([
        userMatch.length
            ? db
                  .select({ id: user.id, name: user.name, image: user.image, role: user.role, discordId: account.accountId })
                  .from(user)
                  .leftJoin(account, and(eq(account.userId, user.id), eq(account.providerId, "discord")))
                  .where(or(...userMatch))
            : [],
        tags.length
            ? db
                  .select({ tag: cocAccountTable.cocAccountTag, townHall: cocAccountTable.townHall, ownerDiscordId: cocAccountTable.discordUserId })
                  .from(cocAccountTable)
                  .where(inArray(cocAccountTable.cocAccountTag, tags))
            : [],
        tags.length
            ? db
                  .selectDistinctOn([cwlApplicationTable.cocAccountTag], {
                      tag: cwlApplicationTable.cocAccountTag,
                      name: cwlApplicationTable.cocAccountName,
                  })
                  .from(cwlApplicationTable)
                  .where(inArray(cwlApplicationTable.cocAccountTag, tags))
                  .orderBy(cwlApplicationTable.cocAccountTag, desc(cwlApplicationTable.appliedAt))
            : [],
        tags.length
            ? db
                  .select({
                      tag: clanApplicationTable.cocAccountTag,
                      name: sql<string | null>`${clanApplicationTable.cocAccountData}->>'name'`,
                      townHall: sql<number | null>`(${clanApplicationTable.cocAccountData}->>'townHallLevel')::int`,
                  })
                  .from(clanApplicationTable)
                  .where(inArray(clanApplicationTable.cocAccountTag, tags))
            : [],
        clanTags.length
            ? db
                  .select({ tag: clanInfoTable.cocClanTag, name: clanInfoTable.cocClanName, code: clanInfoTable.cocClanCode })
                  .from(clanInfoTable)
                  .where(inArray(clanInfoTable.cocClanTag, clanTags))
            : [],
        cwlClanTags.length
            ? db
                  .select({ tag: cwlClanInfoTable.cocClanTag, name: cwlClanInfoTable.cocClanName, league: cwlClanInfoTable.cocClanLeague })
                  .from(cwlClanInfoTable)
                  .where(inArray(cwlClanInfoTable.cocClanTag, cwlClanTags))
            : [],
        seasonIds.length
            ? db.select({ id: cwlSeasonTable.id, name: cwlSeasonTable.name }).from(cwlSeasonTable).where(inArray(cwlSeasonTable.id, seasonIds))
            : [],
        keyIds.length ? db.select({ id: apikey.id, name: apikey.name, start: apikey.start }).from(apikey).where(inArray(apikey.id, keyIds)) : [],
    ]);

    const live = new Map(accounts.map((a) => [a.tag, a]));
    const cwlName = new Map(cwlNames.map((r) => [r.tag, r.name]));
    const app = new Map(appNames.map((r) => [r.tag, r]));
    return {
        users,
        accounts: tags.map((tag) => ({
            tag,
            name: cwlName.get(tag) ?? app.get(tag)?.name ?? null,
            townHall: live.get(tag)?.townHall || app.get(tag)?.townHall || null,
            ownerDiscordId: live.get(tag)?.ownerDiscordId ?? null,
            linked: live.has(tag),
        })),
        clans,
        cwlClans,
        seasons,
        apiKeys,
        channelIds: ids("discord_channel"),
    };
}

export type AuditLookup = Awaited<ReturnType<typeof resolveAuditRefs>>;

const auditPlace = sql`(${auditLogTable.createdAt}, ${auditLogTable.id})`;

async function auditPage(where: SQL | undefined, page: { limit: number; offset?: number; olderThan?: number; newerThan?: number }) {
    const { limit, offset = 0, olderThan, newerThan } = page;
    const spot = (id: number) =>
        sql`(select ${auditLogTable.createdAt}, ${auditLogTable.id} from ${auditLogTable} where ${auditLogTable.id} = ${id})`;
    const order = newerThan ? asc : desc;
    const found = await db
        .select()
        .from(auditLogTable)
        .where(
            and(
                where,
                olderThan ? sql`${auditPlace} < ${spot(olderThan)}` : undefined,
                newerThan ? sql`${auditPlace} > ${spot(newerThan)}` : undefined,
            ),
        )
        .orderBy(order(auditLogTable.createdAt), order(auditLogTable.id))
        .limit(limit + 1)
        .offset(offset);
    const entries = found.slice(0, limit);
    return { entries: newerThan ? entries.reverse() : entries, more: found.length > limit };
}

export async function getAuditLog(opts: AuditLogFilters & { limit?: number; offset?: number; olderThan?: number; newerThan?: number } = {}) {
    const { limit = 50, offset, olderThan, newerThan, ...filters } = opts;
    const where = await auditLogWhere(filters);
    const [{ entries, more }, total] = await Promise.all([
        auditPage(where, { limit, offset, olderThan, newerThan }),
        db.$count(auditLogTable, where),
    ]);
    return { entries, lookup: await resolveAuditRefs(entries), total, more };
}

export async function getAuditLogAround(id: number) {
    const [entry] = await db.select().from(auditLogTable).where(eq(auditLogTable.id, id)).limit(1);
    if (!entry) return null;
    const [above, below, total] = await Promise.all([
        auditPage(undefined, { limit: 25, newerThan: id }),
        auditPage(undefined, { limit: 25, olderThan: id }),
        db.$count(auditLogTable),
    ]);
    const entries = [...above.entries, entry, ...below.entries];
    return { entries, lookup: await resolveAuditRefs(entries), total, newer: above.more, older: below.more };
}

export async function getAuditLogEntry(id: number) {
    const [entry] = await db.select().from(auditLogTable).where(eq(auditLogTable.id, id)).limit(1);
    if (!entry) return null;
    return { entry, lookup: await resolveAuditRefs([entry]) };
}

function utcWindowStart(days: number): Date {
    const start = new Date();
    start.setUTCHours(0, 0, 0, 0);
    start.setUTCDate(start.getUTCDate() - (days - 1));
    return start;
}

function fillDailySeries(rows: { date: string; count: number }[], days: number): { date: string; count: number }[] {
    const counts = new Map(rows.map((r) => [r.date, Number(r.count)]));
    const out: { date: string; count: number }[] = [];
    const cursor = utcWindowStart(days);
    for (let i = 0; i < days; i++) {
        const key = cursor.toISOString().slice(0, 10);
        out.push({ date: key, count: counts.get(key) ?? 0 });
        cursor.setUTCDate(cursor.getUTCDate() + 1);
    }
    return out;
}

export async function getUserJoinTrend(days: number) {
    const rows = await db
        .select({
            date: sql<string>`to_char(date_trunc('day', ${user.createdAt}), 'YYYY-MM-DD')`,
            count: sql<number>`count(*)::int`,
        })
        .from(user)
        .where(gte(user.createdAt, utcWindowStart(days)))
        .groupBy(sql`date_trunc('day', ${user.createdAt})`);
    return { data: fillDailySeries(rows, days) };
}

export async function getAuditTrend(days: number) {
    const rows = await db
        .select({
            date: sql<string>`to_char(date_trunc('day', ${auditLogTable.createdAt}), 'YYYY-MM-DD')`,
            count: sql<number>`count(*)::int`,
        })
        .from(auditLogTable)
        .where(gte(auditLogTable.createdAt, utcWindowStart(days)))
        .groupBy(sql`date_trunc('day', ${auditLogTable.createdAt})`);
    return { data: fillDailySeries(rows, days) };
}

export async function getAuditCategories() {
    const categoryExpr = sql<string>`replace(coalesce(${auditLogTable.targetType}, 'other'), '_', ' ')`;
    const rows = await db
        .select({ category: categoryExpr, count: sql<number>`count(*)::int` })
        .from(auditLogTable)
        .groupBy(categoryExpr)
        .orderBy(desc(sql`count(*)`));
    return { data: rows };
}

export async function getTopAdminActivity(limit: number, days?: number) {
    const inWindow = days ? gte(auditLogTable.createdAt, utcWindowStart(days)) : undefined;
    const discordJoin = and(eq(account.userId, auditLogTable.actorId), eq(account.providerId, "discord"));
    const actors = await db
        .select({
            actorId: auditLogTable.actorId,
            name: user.name,
            image: user.image,
            role: user.role,
            discordId: account.accountId,
            count: sql<number>`count(*)::int`,
        })
        .from(auditLogTable)
        .innerJoin(user, eq(auditLogTable.actorId, user.id))
        .leftJoin(account, discordJoin)
        .where(and(inArray(user.role, ["reviewer", "manager", "admin", "superadmin"]), inWindow))
        .groupBy(auditLogTable.actorId, user.name, user.image, user.role, account.accountId)
        .orderBy(desc(sql`count(*)`))
        .limit(limit);

    if (actors.length === 0) return { data: [] };

    const actorIds = actors.map((a) => a.actorId).filter((id): id is string => id !== null);
    const actionRows = await db
        .select({
            actorId: auditLogTable.actorId,
            action: auditLogTable.action,
            count: sql<number>`count(*)::int`,
        })
        .from(auditLogTable)
        .where(and(inArray(auditLogTable.actorId, actorIds), inWindow))
        .groupBy(auditLogTable.actorId, auditLogTable.action)
        .orderBy(desc(sql`count(*)`));

    const topActions = new Map<string, { action: string; count: number }[]>();
    for (const row of actionRows) {
        if (!row.actorId) continue;
        const list = topActions.get(row.actorId) ?? [];
        if (list.length < 3) list.push({ action: row.action, count: row.count });
        topActions.set(row.actorId, list);
    }

    return { data: actors.map((a) => ({ ...a, topActions: a.actorId ? (topActions.get(a.actorId) ?? []) : [] })) };
}

export async function resolveSeason(seasonId?: number): Promise<{ id: number; name: string } | null> {
    if (seasonId === undefined) {
        const settings = await getSettings();
        seasonId = settings?.currentCwlSeasonId ?? undefined;
    }
    if (seasonId === undefined) return null;
    const [season] = await db
        .select({ id: cwlSeasonTable.id, name: cwlSeasonTable.name })
        .from(cwlSeasonTable)
        .where(eq(cwlSeasonTable.id, seasonId));
    return season ?? null;
}

export async function getCwlAssignmentStats(seasonId?: number) {
    const season = await resolveSeason(seasonId);
    if (!season) return { assigned: 0, unassigned: 0, seasonId: null, seasonName: null };
    const [row] = await db
        .select({
            assigned: sql<number>`(count(*) filter (where ${cwlApplicationTable.assignedTo} is not null))::int`,
            unassigned: sql<number>`(count(*) filter (where ${cwlApplicationTable.assignedTo} is null))::int`,
        })
        .from(cwlApplicationTable)
        .where(eq(cwlApplicationTable.seasonId, season.id));
    return { assigned: row?.assigned ?? 0, unassigned: row?.unassigned ?? 0, seasonId: season.id, seasonName: season.name };
}

export async function getCwlParticipationStats(seasonId?: number) {
    const season = await resolveSeason(seasonId);
    if (!season) return { participated: 0, totalUsers: 0, seasonId: null, seasonName: null };
    const [[participation], [totals]] = await Promise.all([
        db
            .select({ participated: sql<number>`count(distinct ${cwlApplicationTable.discordUserId})::int` })
            .from(cwlApplicationTable)
            .where(eq(cwlApplicationTable.seasonId, season.id)),
        db.select({ total: sql<number>`count(*)::int` }).from(user),
    ]);
    return {
        participated: participation?.participated ?? 0,
        totalUsers: totals?.total ?? 0,
        seasonId: season.id,
        seasonName: season.name,
    };
}

export async function getAdminOverview() {
    const since = utcWindowStart(30);
    const [[users], [accounts], [joins], settings] = await Promise.all([
        db
            .select({
                total: sql<number>`count(*)::int`,
                newLast30d: sql<number>`(count(*) filter (where ${user.createdAt} >= ${since}))::int`,
                banned: sql<number>`(count(*) filter (where ${user.banned}))::int`,
            })
            .from(user),
        db
            .select({
                total: sql<number>`count(*)::int`,
                external: sql<number>`(count(*) filter (where ${cocAccountTable.isExternal}))::int`,
            })
            .from(cocAccountTable),
        db
            .select({ pending: sql<number>`count(*)::int`, oldest: min(clanApplicationTable.createdAt) })
            .from(clanApplicationTable)
            .where(eq(clanApplicationTable.status, "pending")),
        getSettings(),
    ]);
    return {
        users: { total: users?.total ?? 0, newLast30d: users?.newLast30d ?? 0, banned: users?.banned ?? 0 },
        cocAccounts: { total: accounts?.total ?? 0, external: accounts?.external ?? 0 },
        pendingJoinApplications: joins?.pending ?? 0,
        oldestJoinApplicationAt: joins?.oldest?.toISOString() ?? null,
        status: {
            applicationsEnabled: settings?.applicationsEnabled ?? false,
            cwlEnabled: settings?.cwlEnabled ?? false,
            maintenance: settings?.siteMaintenanceMode ?? false,
        },
    };
}

export async function getCwlSeasonOverview(seasonId?: number) {
    const season = await resolveSeason(seasonId);
    if (!season) return { seasonId: null, seasonName: null, applications: 0, applicants: 0, assigned: 0, bonuses: 0, byClan: [], byTownHall: [] };
    const inSeason = eq(cwlApplicationTable.seasonId, season.id);
    const [[totals], [bonuses], byClan, byTownHall] = await Promise.all([
        db
            .select({
                applications: sql<number>`count(*)::int`,
                applicants: sql<number>`count(distinct ${cwlApplicationTable.discordUserId})::int`,
                assigned: sql<number>`(count(*) filter (where ${cwlApplicationTable.assignedTo} is not null))::int`,
            })
            .from(cwlApplicationTable)
            .where(inSeason),
        db
            .select({ count: sql<number>`count(*)::int` })
            .from(cwlBonusTable)
            .where(eq(cwlBonusTable.seasonId, season.id)),
        db
            .select({
                tag: cwlClanInfoTable.cocClanTag,
                name: cwlClanInfoTable.cocClanName,
                league: cwlClanInfoTable.cocClanLeague,
                badge: cwlClanInfoTable.cocClanBadge,
                count: sql<number>`count(${cwlApplicationTable.id})::int`,
            })
            .from(cwlClanInfoTable)
            .leftJoin(cwlApplicationTable, and(eq(cwlApplicationTable.assignedTo, cwlClanInfoTable.cocClanTag), inSeason))
            .groupBy(cwlClanInfoTable.cocClanTag)
            .orderBy(desc(sql`count(${cwlApplicationTable.id})`), asc(cwlClanInfoTable.cocClanName)),
        db
            .select({ townHall: sql<number>`coalesce(${cocAccountTable.townHall}, 0)`, count: sql<number>`count(*)::int` })
            .from(cwlApplicationTable)
            .leftJoin(cocAccountTable, eq(cocAccountTable.cocAccountTag, cwlApplicationTable.cocAccountTag))
            .where(inSeason)
            .groupBy(sql`coalesce(${cocAccountTable.townHall}, 0)`)
            .orderBy(desc(sql`coalesce(${cocAccountTable.townHall}, 0)`)),
    ]);
    return {
        seasonId: season.id,
        seasonName: season.name,
        applications: totals?.applications ?? 0,
        applicants: totals?.applicants ?? 0,
        assigned: totals?.assigned ?? 0,
        bonuses: bonuses?.count ?? 0,
        byClan,
        byTownHall,
    };
}

// Null for a missing key and for someone else's, so routes answer 404 either way and key ids can't be enumerated.
export async function getOwnedApiKey(keyId: string, userId: string) {
    const rows = await db
        .select({
            id: apikey.id,
            name: apikey.name,
            start: apikey.start,
            prefix: apikey.prefix,
            enabled: apikey.enabled,
            permissions: apikey.permissions,
            requestCount: apikey.requestCount,
            remaining: apikey.remaining,
            rateLimitEnabled: apikey.rateLimitEnabled,
            rateLimitMax: apikey.rateLimitMax,
            rateLimitTimeWindow: apikey.rateLimitTimeWindow,
            lastRequest: apikey.lastRequest,
            expiresAt: apikey.expiresAt,
            createdAt: apikey.createdAt,
        })
        .from(apikey)
        .where(and(eq(apikey.id, keyId), eq(apikey.referenceId, userId)))
        .limit(1);
    return rows[0] ?? null;
}

export async function countApiKeysForUser(userId: string): Promise<number> {
    const [row] = await db
        .select({ count: sql<number>`count(*)::int` })
        .from(apikey)
        .where(eq(apikey.referenceId, userId));
    return row?.count ?? 0;
}

// Without this, revoking API access would leave live credentials working.
export async function disableApiKeysForUser(userId: string): Promise<number> {
    const rows = await db.update(apikey).set({ enabled: false }).where(eq(apikey.referenceId, userId)).returning({ id: apikey.id });
    return rows.length;
}

export async function getApiKeyUsageDaily(keyId: string, days: number) {
    const rows = await db
        .select({
            date: sql<string>`to_char(date_trunc('day', ${apiKeyUsageTable.createdAt}), 'YYYY-MM-DD')`,
            count: sql<number>`count(*)::int`,
        })
        .from(apiKeyUsageTable)
        .where(and(eq(apiKeyUsageTable.keyId, keyId), gte(apiKeyUsageTable.createdAt, utcWindowStart(days))))
        .groupBy(sql`date_trunc('day', ${apiKeyUsageTable.createdAt})`);
    return { data: fillDailySeries(rows, days) };
}

export async function getApiKeyUsageSummary(keyId: string, days: number) {
    const [row] = await db
        .select({
            requests: sql<number>`count(*)::int`,
            errors: sql<number>`count(*) filter (where ${apiKeyUsageTable.status} >= 400)::int`,
            p50: sql<number>`coalesce(percentile_cont(0.5) within group (order by ${apiKeyUsageTable.durationMs}), 0)::int`,
            p95: sql<number>`coalesce(percentile_cont(0.95) within group (order by ${apiKeyUsageTable.durationMs}), 0)::int`,
        })
        .from(apiKeyUsageTable)
        .where(and(eq(apiKeyUsageTable.keyId, keyId), gte(apiKeyUsageTable.createdAt, utcWindowStart(days))));

    const requests = row?.requests ?? 0;
    const errors = row?.errors ?? 0;
    return {
        requests,
        errors,
        errorRate: requests > 0 ? errors / requests : 0,
        p50DurationMs: row?.p50 ?? 0,
        p95DurationMs: row?.p95 ?? 0,
    };
}

export async function getApiKeyUsageEndpoints(keyId: string, days: number, limit: number) {
    const rows = await db
        .select({
            method: apiKeyUsageTable.method,
            path: apiKeyUsageTable.path,
            count: sql<number>`count(*)::int`,
            avgDurationMs: sql<number>`coalesce(avg(${apiKeyUsageTable.durationMs}), 0)::int`,
        })
        .from(apiKeyUsageTable)
        .where(and(eq(apiKeyUsageTable.keyId, keyId), gte(apiKeyUsageTable.createdAt, utcWindowStart(days))))
        .groupBy(apiKeyUsageTable.method, apiKeyUsageTable.path)
        .orderBy(desc(sql`count(*)`))
        .limit(limit);
    return { data: rows };
}

export async function getApiKeyUsageStatus(keyId: string, days: number) {
    const statusClassExpr = sql<string>`
        case
            when ${apiKeyUsageTable.status} = 429 then '429'
            when ${apiKeyUsageTable.status} >= 500 then '5xx'
            when ${apiKeyUsageTable.status} >= 400 then '4xx'
            when ${apiKeyUsageTable.status} >= 300 then '3xx'
            else '2xx'
        end`;
    const rows = await db
        .select({ statusClass: statusClassExpr, count: sql<number>`count(*)::int` })
        .from(apiKeyUsageTable)
        .where(and(eq(apiKeyUsageTable.keyId, keyId), gte(apiKeyUsageTable.createdAt, utcWindowStart(days))))
        .groupBy(statusClassExpr)
        .orderBy(desc(sql`count(*)`));
    return { data: rows };
}
