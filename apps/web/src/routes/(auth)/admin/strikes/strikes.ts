import type { GetStrikeBoardResponse, PostStrikesBody } from "@repo/clashofclans-client";

export type Board = GetStrikeBoardResponse["data"];
export type Suggestion = Board["suggestions"][number];
export type SuggestionItem = Suggestion["items"][number];
export type Person = SuggestionItem["player"];
export type StrikePlayer = Board["players"][number];
export type SeasonMember = Board["season"]["members"][number];
export type UnsentPost = Board["unsent"][number];
export type StrikeConfig = Omit<Board["config"], "saved">;
export type StrikeRule = StrikeConfig["rules"][number];
export type Draft = PostStrikesBody["entries"][number] & { player: Person };

export const KIND_ICONS: Record<Suggestion["kind"], string> = {
    war: "labels/attacks",
    raid: "labels/clan-capital",
    season: "labels/donations",
    games: "labels/clan-games",
};

export const pts = (n: number) => String(Math.round(n * 10) / 10);
export const signed = (n: number) => (n > 0 ? "+" : "−") + pts(Math.abs(n));
export const plural = (n: number, word: string) => `${n.toLocaleString()} ${word}${n === 1 ? "" : "s"}`;

export const clanLabel = (clan: { name: string | null; code: string }) => clan.name ?? clan.code;

export const stepPoints = (points: number, by: number) => {
    const next = points + by || by;
    return Math.max(-20, Math.min(20, next));
};
