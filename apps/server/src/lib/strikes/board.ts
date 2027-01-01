import { cocClient, reportCocError } from "@/lib/coc";
import { deriveWar, normalizeTag, parseCocTime } from "@/lib/coc/war-log";
import { db } from "@/lib/db";
import {
    account,
    clanGamesStatTable,
    clanInfoTable,
    clanSeasonStatTable,
    clanWarTable,
    cocAccountTable,
    strikeConfigTable,
    strikePostTable,
    strikeSkipTable,
    strikeTable,
    user,
} from "@/lib/db/schema";
import { byPlayer, getConfig, readLedger, type StrikeRow } from "@/lib/strikes/ledger";
import {
    AUTO_RULES,
    balance,
    checkGames,
    checkRaid,
    checkSeason,
    checkWar,
    STARTER_CONFIG,
    type Finding,
    type StrikeRule,
} from "@/lib/strikes/rules";
import { gamesMonth } from "@/lib/strikes/tracker";
import { savedGameTag } from "@/lib/sync/store";
import { gameTag, type APIClanWar } from "@repo/clashofclans-api";
import { Util } from "clashofclans.js";
import { and, asc, desc, eq, gt, inArray, isNotNull, isNull, lt, max, or } from "drizzle-orm";

const DAY = 86400_000;
const LOOK_BACK_MS = 14 * DAY;
const PRESENT_MS = 2 * 3600_000;

export type StrikeClan = typeof clanInfoTable.$inferSelect;

export async function findStrikeClan(tag: string): Promise<StrikeClan | null> {
    const wanted = normalizeTag(tag);
    const clans = await db.select().from(clanInfoTable);
    return clans.find((clan) => normalizeTag(clan.cocClanTag) === wanted) ?? null;
}

export async function listStrikeClans() {
    return db.select().from(clanInfoTable).orderBy(asc(clanInfoTable.cocClanCode));
}

export type Owner = { id: string | null; discordId: string; name: string | null; image: string | null; role: string | null };

export async function ownersOf(playerTags: string[]): Promise<Map<string, Owner>> {
    if (!playerTags.length) return new Map();
    const rows = await db
        .select({
            tag: cocAccountTable.cocAccountTag,
            discordId: cocAccountTable.discordUserId,
            id: user.id,
            name: user.name,
            image: user.image,
            role: user.role,
        })
        .from(cocAccountTable)
        .leftJoin(account, eq(account.accountId, cocAccountTable.discordUserId))
        .leftJoin(user, eq(user.id, account.userId))
        .where(inArray(savedGameTag(cocAccountTable.cocAccountTag), playerTags))
        // The correctly spelled account comes last, so it wins.
        .orderBy(eq(cocAccountTable.cocAccountTag, savedGameTag(cocAccountTable.cocAccountTag)));
    return new Map(rows.map(({ tag, ...owner }) => [gameTag(tag), owner]));
}

/** The last one seen, so someone who was kicked keeps theirs. Town Halls never go down, so the highest is the newest. */
export async function townHallsOf(playerTags: string[]): Promise<Map<string, number>> {
    if (!playerTags.length) return new Map();
    const linkedTag = savedGameTag(cocAccountTable.cocAccountTag);
    const rows = await db
        .select({ tag: clanSeasonStatTable.playerTag, townHall: max(clanSeasonStatTable.townHall) })
        .from(clanSeasonStatTable)
        .where(inArray(clanSeasonStatTable.playerTag, playerTags))
        .groupBy(clanSeasonStatTable.playerTag)
        .unionAll(
            db
                .select({ tag: linkedTag, townHall: max(cocAccountTable.townHall) })
                .from(cocAccountTable)
                .where(inArray(linkedTag, playerTags))
                .groupBy(linkedTag),
        );
    const found = new Map<string, number>();
    for (const { tag, townHall } of rows) if (townHall) found.set(tag, Math.max(townHall, found.get(tag) ?? 0));
    return found;
}

export async function readSeason(clanTag: string, at: Date) {
    const season = Util.getLeagueSeason(at);
    const rows = await db
        .select()
        .from(clanSeasonStatTable)
        .where(and(eq(clanSeasonStatTable.clanTag, clanTag), eq(clanSeasonStatTable.seasonId, season.id)));
    const start = season.startTime.getTime();
    const middle = (start + season.endTime.getTime()) / 2;
    const asOf = rows.length ? Math.max(...rows.map((r) => r.updatedAt.getTime())) : null;
    const trackedFrom = rows.length ? Math.min(...rows.map((r) => r.firstSeenAt.getTime())) : 0;
    // Nobody winning a single attack means the counter is stuck, not that the whole clan stopped playing.
    const winsWork = rows.some((r) => (r.winsEnd ?? 0) > (r.winsStart ?? 0));
    const members = rows
        .filter((r) => asOf !== null && r.updatedAt.getTime() > asOf - PRESENT_MS)
        .map((r) => {
            const seen = r.firstSeenAt.getTime();
            return {
                tag: r.playerTag,
                name: r.playerName,
                townHall: r.townHall,
                donations: r.donated + r.received,
                attacks: winsWork && r.winsStart !== null && r.winsEnd !== null && seen < start + 2 * DAY ? r.winsEnd - r.winsStart : null,
                isNew: seen > middle && seen > trackedFrom + 3600_000,
            };
        });
    return { id: season.id, startsAt: season.startTime, endsAt: season.endTime, asOf: asOf === null ? null : new Date(asOf), members };
}

type Group = { id: string; kind: "war" | "raid" | "season" | "games"; title: string; at: Date; findings: Finding[] };

async function warGroups(clanTag: string, rules: StrikeRule[], since: Date): Promise<Group[]> {
    const wars = await db
        .select()
        .from(clanWarTable)
        .where(
            and(
                eq(clanWarTable.clanTag, normalizeTag(clanTag)),
                eq(clanWarTable.state, "warEnded"),
                gt(clanWarTable.endTime, since),
                isNotNull(clanWarTable.data),
            ),
        )
        .orderBy(desc(clanWarTable.endTime));
    return wars.flatMap((war) => {
        const { clan, attacks } = deriveWar(war.data as APIClanWar);
        // Hits the tracker didn't see would read as missed attacks.
        if (attacks.filter((a) => a.side === "clan").length < war.clanAttacks) return [];
        return [
            {
                id: `war:${war.id}`,
                kind: "war" as const,
                title: `vs ${war.opponentName ?? "Unknown clan"}`,
                at: war.endTime,
                findings: checkWar({ result: war.result, attacksPerMember: war.attacksPerMember, clan, attacks }, rules),
            },
        ];
    });
}

const shortDate = (at: Date) => at.toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });

async function raidGroups(clanTag: string, rules: StrikeRule[], since: Date): Promise<Group[]> {
    if (!rules.some((r) => r.check === "raid_attacks" || r.check === "raid_gold")) return [];
    try {
        const { items } = await cocClient.getCapitalRaidSeasons(clanTag, { limit: 3 });
        return items.flatMap((raid) => {
            const endedAt = parseCocTime(raid.endTime);
            if (raid.state !== "ended" || endedAt < since || !raid.members) return [];
            const startedAt = parseCocTime(raid.startTime);
            return [
                {
                    id: `raid:${startedAt.toISOString().slice(0, 10)}`,
                    kind: "raid" as const,
                    title: `Raid weekend ${shortDate(startedAt)}`,
                    at: endedAt,
                    findings: checkRaid(raid.members, rules),
                },
            ];
        });
    } catch (error) {
        reportCocError(error);
        return [];
    }
}

async function seasonGroup(clan: StrikeClan, rules: StrikeRule[], now: Date): Promise<Group[]> {
    const last = await readSeason(clan.cocClanTag, new Date(Util.getLeagueSeason(now).startTime.getTime() - DAY));
    if (!last.asOf || last.endsAt.getTime() < now.getTime() - LOOK_BACK_MS) return [];
    // Counts that stopped well before the end would blame people for donations we never saw.
    if (last.asOf.getTime() < last.endsAt.getTime() - PRESENT_MS) return [];
    const needs = { donations: clan.donationsRequirement, attacks: clan.attacksRequirement };
    return [
        {
            id: `season:${last.id}`,
            kind: "season",
            title: `Season ${shortDate(last.startsAt)} – ${shortDate(last.endsAt)}`,
            at: last.endsAt,
            findings: checkSeason(
                last.members.filter((m) => !m.isNew),
                needs,
                rules,
            ),
        },
    ];
}

async function gamesGroup(
    clan: StrikeClan,
    rules: StrikeRule[],
    members: { tag: string; name: string; townHall: number }[],
    now: Date,
): Promise<Group[]> {
    if (!members.length) return [];
    const latest = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 28, 8));
    const endsAt = latest <= now ? latest : new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 28, 8));
    if (endsAt.getTime() < now.getTime() - LOOK_BACK_MS) return [];
    const startsAt = new Date(endsAt.getTime() - 6 * DAY);
    const month = gamesMonth(endsAt);
    const stats = await db
        .select()
        .from(clanGamesStatTable)
        .where(
            and(
                eq(clanGamesStatTable.month, month),
                inArray(
                    clanGamesStatTable.playerTag,
                    members.map((m) => m.tag),
                ),
            ),
        );
    const byTag = new Map(stats.filter((s) => s.firstSeenAt < startsAt && s.updatedAt >= endsAt).map((s) => [s.playerTag, s]));
    const scores = members.flatMap((m) => {
        const stat = byTag.get(m.tag);
        return stat ? [{ ...m, score: stat.endPoints - stat.startPoints }] : [];
    });
    const name = endsAt.toLocaleDateString("en-GB", { month: "long", timeZone: "UTC" });
    return [
        {
            id: `games:${month}`,
            kind: "games",
            title: `${name} Clan Games`,
            at: endsAt,
            findings: checkGames(scores, clan.clangamesRequirement, rules),
        },
    ];
}

export function currentStrikes(rows: StrikeRow[]) {
    return [...byPlayer(rows)]
        .flatMap(([tag, entries]) => {
            const { total, active } = balance(entries);
            return total ? [{ tag, name: entries.at(-1)!.playerName, total, entries: active.toReversed() }] : [];
        })
        .sort((a, b) => b.total - a.total || a.name.localeCompare(b.name));
}

export const STUCK_MS = 2 * 60_000;

export async function getBoard(clan: StrikeClan, now = new Date()) {
    const { cocClanTag: clanTag } = clan;
    const since = new Date(now.getTime() - LOOK_BACK_MS);
    const [config, ledger, season, skipped, unsent] = await Promise.all([
        getConfig(clanTag),
        readLedger(db, clanTag),
        readSeason(clanTag, now),
        db.select({ key: strikeSkipTable.sourceKey }).from(strikeSkipTable).where(eq(strikeSkipTable.clanTag, clanTag)),
        db
            .select()
            .from(strikePostTable)
            .where(
                and(
                    eq(strikePostTable.clanTag, clanTag),
                    gt(strikePostTable.createdAt, since),
                    or(isNull(strikePostTable.endsAt), gt(strikePostTable.endsAt, now)),
                    or(
                        eq(strikePostTable.discordState, "failed"),
                        and(eq(strikePostTable.discordState, "sending"), lt(strikePostTable.createdAt, new Date(now.getTime() - STUCK_MS))),
                    ),
                ),
            )
            .orderBy(desc(strikePostTable.createdAt)),
    ]);
    const groups = (
        await Promise.all([
            warGroups(clanTag, config.rules, since),
            raidGroups(clanTag, config.rules, since),
            seasonGroup(clan, config.rules, now),
            gamesGroup(clan, config.rules, season.members, now),
        ])
    )
        .flat()
        .sort((a, b) => b.at.getTime() - a.at.getTime());

    const skips = new Set(skipped.map((s) => s.key));
    const posted = new Set(ledger.map((row) => row.sourceKey));
    const players = currentStrikes(ledger);
    const tags = [
        ...new Set([...players.map((p) => p.tag), ...season.members.map((m) => m.tag), ...groups.flatMap((g) => g.findings.map((f) => f.playerTag))]),
    ];
    const [owners, townHalls] = await Promise.all([ownersOf(tags), townHallsOf(tags)]);
    const person = (tag: string, name: string, townHall: number | null = null) => ({
        tag,
        name,
        townHall: townHall ?? townHalls.get(tag) ?? null,
        owner: owners.get(tag) ?? null,
    });
    const findings = (hidden: boolean) =>
        groups.flatMap(({ findings: found, at, ...group }) => {
            const items = found.flatMap((f) => {
                const key = `${group.id}:${f.rule.id}:${f.playerTag}`;
                if (posted.has(key) || skips.has(key) !== hidden) return [];
                return [
                    { key, player: person(f.playerTag, f.playerName, f.townHall), points: f.rule.points, reason: f.rule.label, detail: f.detail },
                ];
            });
            return items.length ? [{ ...group, at: at.toISOString(), items }] : [];
        });
    return {
        clan: { tag: clanTag, code: clan.cocClanCode, name: clan.cocClanName, hasChannel: !!clan.discordStrikeChannelId },
        config,
        autoRules: AUTO_RULES,
        suggestions: findings(false),
        skipped: findings(true),
        players: players.map(({ tag, name, total, entries }) => ({
            ...person(tag, name),
            total,
            entries: entries.map(({ id, points, reason, context, createdAt, sourceKey }) => ({
                id,
                points,
                reason,
                context,
                at: createdAt.toISOString(),
                automatic: !!sourceKey?.startsWith("auto:"),
            })),
        })),
        season: {
            endsAt: season.endsAt.toISOString(),
            asOf: season.asOf?.toISOString() ?? null,
            donations: clan.donationsRequirement,
            attacks: clan.attacksRequirement,
            members: season.members
                .map(({ tag, name, donations, attacks, isNew }) => ({ ...person(tag, name), donations, attacks, isNew }))
                .sort((a, b) => a.donations - b.donations),
        },
        unsent: unsent.flatMap(({ id, kind, items, discordError }) => {
            const rows = kind === "notice" ? (items ?? []) : ledger.filter((row) => row.postId === id);
            const names = [...new Set(rows.map((row) => row.playerName))];
            return names.length ? [{ id, kind: kind as "strikes" | "notice", error: discordError, players: names }] : [];
        }),
    };
}

export async function getStrikeClans() {
    const clans = await listStrikeClans();
    const [rows, configs] = await Promise.all([
        db.select().from(strikeTable).orderBy(asc(strikeTable.createdAt), asc(strikeTable.id)),
        db.select({ clanTag: strikeConfigTable.clanTag, kickAt: strikeConfigTable.kickAt }).from(strikeConfigTable),
    ]);
    const ledgers = Map.groupBy(rows, (row) => row.clanTag);
    const limits = new Map(configs.map((config) => [config.clanTag, config.kickAt]));
    return clans.map(({ cocClanTag: tag, cocClanCode: code, cocClanName: name, cocClanBadge: badge }) => {
        const players = currentStrikes(ledgers.get(tag) ?? []);
        const kickAt = limits.get(tag) ?? STARTER_CONFIG.kickAt;
        return { tag, code, name, badge, withStrikes: players.length, atLimit: players.filter((p) => p.total >= kickAt).length };
    });
}

export async function getPublicStrikes(clan: StrikeClan, now = new Date()) {
    const { cocClanTag: clanTag } = clan;
    const [{ kickAt, rules, reduceDays, resetMonths }, ledger, [notice]] = await Promise.all([
        getConfig(clanTag),
        readLedger(db, clanTag),
        db
            .select()
            .from(strikePostTable)
            .where(and(eq(strikePostTable.clanTag, clanTag), eq(strikePostTable.kind, "notice"), gt(strikePostTable.endsAt, now)))
            .orderBy(desc(strikePostTable.createdAt))
            .limit(1),
    ]);
    const players = currentStrikes(ledger);
    const tags = [...new Set([...players.map((p) => p.tag), ...(notice?.items ?? []).map((item) => item.playerTag)])];
    const [owners, townHalls] = await Promise.all([ownersOf(tags), townHallsOf(tags)]);
    // Anyone can read this, so the Discord ID stays out.
    const member = (tag: string) => {
        const owner = owners.get(tag);
        return owner?.name ? { name: owner.name, image: owner.image, role: owner.role } : null;
    };
    return {
        kickAt,
        rules: rules.map(({ label, points }) => ({ label, points })),
        reduceDays,
        resetMonths,
        updatedAt: ledger.at(-1)?.createdAt.toISOString() ?? null,
        players: players.map(({ tag, name, total, entries }) => ({
            tag,
            name,
            townHall: townHalls.get(tag) ?? null,
            member: member(tag),
            total,
            entries: entries.map(({ points, reason, context, createdAt }) => ({ points, reason, context, at: createdAt.toISOString() })),
        })),
        notice: notice
            ? {
                  at: notice.createdAt.toISOString(),
                  endsAt: notice.endsAt!.toISOString(),
                  note: notice.note,
                  items: (notice.items ?? []).map(({ playerTag, playerName, kind, value, target }) => ({
                      name: playerName,
                      townHall: townHalls.get(playerTag) ?? null,
                      member: member(playerTag),
                      kind,
                      value,
                      target,
                  })),
              }
            : null,
    };
}
