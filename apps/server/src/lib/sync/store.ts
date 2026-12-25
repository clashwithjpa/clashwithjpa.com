import { db } from "@/lib/db";
import { cocAccountTable } from "@/lib/db/schema";
import type { APIClan, APIPlayer } from "@repo/clashofclans-api";
import * as Sentry from "@sentry/node";
import { sql, type SQLWrapper } from "drizzle-orm";

const WRITE_AFTER_MS = 150;

export const savedGameTag = (column: SQLWrapper) => sql<string>`replace(upper(${column}), 'O', '0')`;

export const playerValues = ({ name, clan, role }: Pick<APIPlayer, "name" | "clan" | "role">) => ({
    playerName: name,
    clanTag: clan?.tag ?? null,
    clanName: clan?.name ?? null,
    clanBadge: clan?.badgeUrls?.small ?? null,
    clanRole: clan ? (role ?? null) : null,
});

type Row = { tag: string; townHall: number } & ReturnType<typeof playerValues>;

// Answers wait here for a moment, so a whole clan becomes one write.
let players = new Map<string, Row>();
let clans = new Map<string, string[]>();
let timer: ReturnType<typeof setTimeout> | null = null;
let writing: Promise<void> = Promise.resolve();

function schedule() {
    timer ??= setTimeout(() => void flush().catch((error) => Sentry.captureException(error)), WRITE_AFTER_MS);
}

export function keepPlayer(player: APIPlayer) {
    players.set(player.tag, { tag: player.tag, townHall: player.townHallLevel, ...playerValues(player) });
    schedule();
}

export function keepClan(clan: APIClan) {
    if (!clan.memberList?.length) return;
    for (const { tag, name, role, townHallLevel } of clan.memberList)
        players.set(tag, { tag, townHall: townHallLevel, ...playerValues({ name, role, clan }) });
    clans.set(
        clan.tag,
        clan.memberList.map((m) => m.tag),
    );
    schedule();
}

export function flush(): Promise<void> {
    if (timer) clearTimeout(timer);
    timer = null;
    const rows = [...players.values()];
    const rosters = clans;
    players = new Map();
    clans = new Map();
    const run = writing.then(async () => {
        await savePlayers(rows);
        await recheckLeavers(rosters);
    });
    writing = run.catch(() => {});
    return run;
}

async function savePlayers(rows: Row[]) {
    if (!rows.length) return;
    const column = (key: keyof Row, type: "text" | "int") => sql`${sql.param(rows.map((row) => row[key]))}::${sql.raw(type)}[]`;
    // Town Halls never go down, so an older value from the sheet can't win.
    await db.execute(sql`
        update ${cocAccountTable} as t
        set player_name = v.player_name, clan_tag = v.clan_tag, clan_name = v.clan_name, clan_badge = v.clan_badge, clan_role = v.clan_role,
            town_hall = greatest(t.town_hall, v.town_hall), seen_at = now() at time zone 'utc'
        from unnest(${column("tag", "text")}, ${column("playerName", "text")}, ${column("clanTag", "text")}, ${column("clanName", "text")},
            ${column("clanBadge", "text")}, ${column("clanRole", "text")}, ${column("townHall", "int")})
            as v(tag, player_name, clan_tag, clan_name, clan_badge, clan_role, town_hall)
        where ${savedGameTag(sql`t.coc_account_tag`)} = v.tag
            and (
                t.seen_at is null or t.seen_at < now() at time zone 'utc' - interval '2 minutes' or t.town_hall < v.town_hall
                or (t.player_name, t.clan_tag, t.clan_name, t.clan_badge, t.clan_role)
                    is distinct from (v.player_name, v.clan_tag, v.clan_name, v.clan_badge, v.clan_role)
            )
    `);
}

/** Someone saved in a clan that no longer lists them has moved, so they're the next to be asked for. */
async function recheckLeavers(rosters: Map<string, string[]>) {
    if (!rosters.size) return;
    const members = [...rosters.values()].flat();
    await db.execute(sql`
        update ${cocAccountTable} as t set seen_at = 'epoch'
        where t.clan_tag = any(${sql.param([...rosters.keys()])}::text[]) and t.seen_at > 'epoch'
            and ${savedGameTag(sql`t.coc_account_tag`)} <> all(${sql.param(members)}::text[])
    `);
}
