import type { GetCommunityReviewCountsResponse } from "@repo/clashofclans-client";

export type Counts = GetCommunityReviewCountsResponse["data"];
export const VIEWS = [
    { key: "reported-posts", kind: "posts", status: "reported", label: "Reported posts", empty: "No reported posts" },
    { key: "reported-comments", kind: "comments", status: "reported", label: "Reported comments", empty: "No reported comments" },
    { key: "hidden-posts", kind: "posts", status: "hidden", label: "Hidden posts", empty: "No hidden posts" },
    { key: "hidden-comments", kind: "comments", status: "hidden", label: "Hidden comments", empty: "No hidden comments" },
] as const;
export type View = (typeof VIEWS)[number];
