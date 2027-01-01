import { getCwlClanRoster, type GetCwlClanRosterResponse } from "@repo/clashofclans-client";

type Data = GetCwlClanRosterResponse["data"];
export type RosterMember = Data["members"][number];
export type WarDay = Data["days"][number];
export type Roster = ({ ok: true; members: Map<string, RosterMember> } & Omit<Data, "members">) | { ok: false };

export type MemberWars = { days: WarDay[]; marks: RosterMember["days"] };

export async function fetchRoster(tag: string, seasonId?: number): Promise<Roster> {
    try {
        const resp = await getCwlClanRoster({ path: { tag }, query: { seasonId } });
        if (resp.data) return { ok: true, ...resp.data.data, members: new Map(resp.data.data.members.map((m) => [m.tag, m])) };
    } catch {}
    return { ok: false };
}

export function warsOf(roster: Roster | undefined, tag: string): MemberWars | undefined {
    const member = roster?.ok && roster.started && roster.members.get(tag);
    return member ? { days: roster.days, marks: member.days } : undefined;
}

export const countMissed = (members: RosterMember[], days: WarDay[]) =>
    members.reduce((sum, m) => sum + m.days.filter((mark, i) => mark && !mark.attack && days[i] === "warEnded").length, 0);
