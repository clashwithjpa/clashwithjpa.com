import { levelsOf, type Levels } from "@/lib/coc/war-weight";
import { db } from "@/lib/db";
import { clanInfoTable, cocAccountTable, cwlClanInfoTable } from "@/lib/db/schema";
import type { APIClan, APIPlayer } from "@repo/clashofclans-api";
import * as Sentry from "@sentry/node";
import { and, eq, or, sql, type SQLWrapper } from "drizzle-orm";

const WRITE_AFTER_MS = 150;

export const savedGameTag = (column: SQLWrapper) => sql<string>`replace(upper(${column}), 'O', '0')`;

export const playerValues = ({ name, clan, role }: Pick<APIPlayer, "name" | "clan" | "role">) => ({
    playerName: name,
    clanTag: clan?.tag ?? null,
    clanName: clan?.name ?? null,
    clanBadge: clan?.badgeUrls?.small ?? null,
    clanRole: clan ? (role ?? null) : null,
});

export const capitalGoldOf = (player: APIPlayer) => ({
    capitalGoldLooted: player.achievements.find((a) => a.name === "Aggressive Capitalism")?.value ?? null,
    capitalGoldContributed: player.clanCapitalContributions ?? null,
});

const badgeOf = (clan: APIClan) => clan.badgeUrls?.medium ?? null;

export function cwlClanValues(clan: APIClan) {
    const leader = clan.memberList.find((m) => m.role === "leader");
    return {
        cocClanName: clan.name,
        cocClanLeague: clan.warLeague?.name ?? "Unranked",
        cocClanLeader: leader?.name ?? "Unknown",
        cocClanLeaderTag: leader?.tag ?? null,
        cocClanLeaderTownHall: leader?.townHallLevel ?? null,
        cocClanBadge: badgeOf(clan),
    } satisfies Partial<typeof cwlClanInfoTable.$inferInsert>;
}

type Row = { tag: string; townHall: number; levels?: Levels; warPreference?: APIPlayer["warPreference"] } & ReturnType<typeof playerValues> &
    Partial<ReturnType<typeof capitalGoldOf>>;

// Answers wait here for a moment, so a whole clan becomes one write.
let players = new Map<string, Row>();
let clans = new Map<string, APIClan>();
let timer: ReturnType<typeof setTimeout> | null = null;
let writing: Promise<void> = Promise.resolve();

function schedule() {
    timer ??= setTimeout(() => void flush().catch((error) => Sentry.captureException(error)), WRITE_AFTER_MS);
}

export function keepPlayer(player: APIPlayer) {
    players.set(player.tag, {
        tag: player.tag,
        townHall: player.townHallLevel,
        levels: levelsOf(player),
        warPreference: player.warPreference,
        ...capitalGoldOf(player),
        ...playerValues(player),
    });
    schedule();
}

export function keepClan(clan: APIClan) {
    if (!clan.memberList?.length) return;
    for (const { tag, name, role, townHallLevel } of clan.memberList)
        players.set(tag, { ...players.get(tag), tag, townHall: townHallLevel, ...playerValues({ name, role, clan }) });
    clans.set(clan.tag, clan);
    schedule();
}

export function flush(): Promise<void> {
    if (timer) clearTimeout(timer);
    timer = null;
    const rows = [...players.values()];
    const answers = [...clans.values()];
    players = new Map();
    clans = new Map();
    const run = writing.then(async () => {
        await savePlayers(rows);
        await recheckLeavers(answers);
        await saveClans(answers);
    });
    writing = run.catch(() => {});
    return run;
}

async function savePlayers(rows: Row[]) {
    if (!rows.length) return;
    const column = (key: keyof Row, type: "text" | "int") => sql`${sql.param(rows.map((row) => row[key]))}::${sql.raw(type)}[]`;
    // Postgres can't unnest arrays inside an array, so levels travel as text.
    const levels = sql`${sql.param(rows.map((row) => row.levels && `{${row.levels}}`))}::text[]`;
    await db.execute(sql`
        update ${cocAccountTable} as t
        set player_name = v.player_name, clan_tag = v.clan_tag, clan_name = v.clan_name, clan_badge = v.clan_badge, clan_role = v.clan_role,
            town_hall = greatest(t.town_hall, v.town_hall), seen_at = now() at time zone 'utc',
            levels = coalesce(v.levels::int[], t.levels), levels_at = case when v.levels is null then t.levels_at else now() at time zone 'utc' end,
            war_preference = coalesce(v.war_preference, t.war_preference),
            capital_gold_looted = coalesce(v.capital_looted, t.capital_gold_looted),
            capital_gold_contributed = coalesce(v.capital_contributed, t.capital_gold_contributed)
        from unnest(${column("tag", "text")}, ${column("playerName", "text")}, ${column("clanTag", "text")}, ${column("clanName", "text")},
            ${column("clanBadge", "text")}, ${column("clanRole", "text")}, ${column("townHall", "int")}, ${levels},
            ${column("warPreference", "text")}, ${column("capitalGoldLooted", "int")}, ${column("capitalGoldContributed", "int")})
            as v(tag, player_name, clan_tag, clan_name, clan_badge, clan_role, town_hall, levels, war_preference, capital_looted, capital_contributed)
        where ${savedGameTag(sql`t.coc_account_tag`)} = v.tag
            and (
                t.seen_at is null or t.seen_at < now() at time zone 'utc' - interval '2 minutes' or t.town_hall < v.town_hall
                or (t.player_name, t.clan_tag, t.clan_name, t.clan_badge, t.clan_role)
                    is distinct from (v.player_name, v.clan_tag, v.clan_name, v.clan_badge, v.clan_role)
                or t.war_preference is distinct from coalesce(v.war_preference, t.war_preference)
                or t.capital_gold_looted is distinct from coalesce(v.capital_looted, t.capital_gold_looted)
                or t.capital_gold_contributed is distinct from coalesce(v.capital_contributed, t.capital_gold_contributed)
                or (v.levels is not null and (t.levels is distinct from v.levels::int[] or t.levels_at < now() at time zone 'utc' - interval '12 hours'))
            )
    `);
}

/** Someone saved in a clan that no longer lists them has moved, so they're the next to be asked for. */
async function recheckLeavers(answers: APIClan[]) {
    if (!answers.length) return;
    const members = answers.flatMap((clan) => clan.memberList.map((m) => m.tag));
    await db.execute(sql`
        update ${cocAccountTable} as t set seen_at = 'epoch'
        where t.clan_tag = any(${sql.param(answers.map((clan) => clan.tag))}::text[]) and t.seen_at > 'epoch'
            and ${savedGameTag(sql`t.coc_account_tag`)} <> all(${sql.param(members)}::text[])
    `);
}

async function saveClans(answers: APIClan[]) {
    for (const clan of answers) {
        const values = cwlClanValues(clan);
        const changed = Object.entries(values).map(([key, value]) => sql`${cwlClanInfoTable[key as keyof typeof values]} is distinct from ${value}`);
        await db
            .update(cwlClanInfoTable)
            .set(values)
            .where(and(eq(cwlClanInfoTable.cocClanTag, clan.tag), or(...changed)));
        const badge = values.cocClanBadge;
        if (!badge) continue;
        await db
            .update(clanInfoTable)
            .set({ cocClanBadge: badge })
            .where(and(eq(clanInfoTable.cocClanTag, clan.tag), sql`${clanInfoTable.cocClanBadge} is distinct from ${badge}`));
    }
}
