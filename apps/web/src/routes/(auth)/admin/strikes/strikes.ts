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

export const pts = (n: number) => String(Math.round(n * 10) / 10);
export const signed = (n: number) => (n > 0 ? "+" : "−") + pts(Math.abs(n));
export const plural = (n: number, word: string) => `${n.toLocaleString()} ${word}${n === 1 ? "" : "s"}`;

export const clanLabel = (clan: { name: string | null; code: string }) => clan.name ?? clan.code;

export const stepPoints = (points: number, by: number) => {
    const next = points + by || by;
    return Math.max(-20, Math.min(20, next));
};

export const TABLE = "@container -mx-2 overflow-hidden rounded-3xl bg-taupe-900 sm:mx-0";
export const TABLE_HEAD = "flex min-h-11 items-center gap-2.5 bg-taupe-800/50 px-3 py-1 @2xl:gap-4 @2xl:px-4";
export const TABLE_ROW = "flex min-h-12 items-center gap-2.5 px-3 py-1.5 transition-colors duration-200 @2xl:gap-4 @2xl:px-4";
export const rowTone = (on: boolean) => (on ? "bg-taupe-800" : "hover:bg-taupe-800/60");
