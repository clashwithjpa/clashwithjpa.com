import { formatCountdown, tagToSlug } from "#lib/components/coc/war-log/warLog.js";
import type { GetCwlMonitorClanResponse, GetCwlMonitorResponse } from "@repo/clashofclans-client";

export type CwlClan = GetCwlMonitorResponse["data"]["clans"][number];
export type CwlClanDetail = GetCwlMonitorClanResponse["data"]["clan"];
export type CwlWar = NonNullable<CwlClan["days"][number]>;
export type CwlStatus = CwlClan["status"];
export type Fighter = CwlClanDetail["lineups"][number][number];
export type Standing = CwlClanDetail["standings"][number];

const GREY = "from-taupe-400 to-taupe-600";

export const STATUS: Record<CwlStatus, { label: string; chip: string }> = {
    inWar: { label: "Battle day", chip: "from-[#f2604a] to-[#a51f14]" },
    preparation: { label: "Preparation", chip: "from-[#ffcd6a] to-[#d97a1e]" },
    waiting: { label: "Starting soon", chip: "from-[#ffcd6a] to-[#d97a1e]" },
    ended: { label: "Finished", chip: GREY },
    idle: { label: "Not started", chip: GREY },
    unknown: { label: "No answer", chip: GREY },
};

export const NO_WAR: Partial<Record<CwlStatus, string>> = {
    waiting: "Signed up. The next war shows up here as soon as the game has it.",
    idle: "Not in a league group yet. It shows up here once the clan signs up.",
    unknown: "Clash of Clans isn't answering for this clan right now.",
};

export const cwlHref = (tag: string) => `/cwl?clan=${tagToSlug(tag)}#monitor`;
export const inGameHref = (tag: string) => `https://link.clashofclans.com/en?action=OpenClanProfile&tag=${encodeURIComponent(tag)}`;
export const warOf = (clan: CwlClan) => (clan.day ? clan.days[clan.day - 1] : null);
export const attacksLeft = (war: CwlWar) => war.size - war.clan.attacks;
export const hasStarted = (war: CwlWar) => war.state !== "preparation";

export function countdown(war: CwlWar, now: number) {
    if (war.state === "warEnded") return null;
    const starts = war.state === "preparation";
    return { label: starts ? "Starts in" : "Ends in", left: formatCountdown(Date.parse(starts ? war.startTime : war.endTime) - now) };
}

export function dayText(war: CwlWar | null, day: number) {
    if (!war) return `Day ${day}: not drawn yet`;
    const { clan, opponent } = war;
    if (war.state === "preparation") return `Day ${day}: next up against ${opponent.name}`;
    const score = `${clan.stars} to ${opponent.stars} against ${opponent.name}`;
    const verb = war.result ? { win: "won", lose: "lost", tie: "drew" }[war.result] : "fighting,";
    return `Day ${day}: ${verb} ${score}`;
}
