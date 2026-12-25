import { PUBLIC_SERVER_URL } from "$app/env/public";
import type { GetCommunityPostsResponse } from "@repo/clashofclans-client";

export type Post = GetCommunityPostsResponse["data"]["posts"][number];
export type Army = NonNullable<Post["army"]>;
export const postPath = (id: number) => `/dashboard/community?post=${id}`;
export const mediaUrl = (post: Post, size: "thumbnail" | "full") =>
    `${PUBLIC_SERVER_URL}/community/posts/${post.id}/media/${size}?v=${post.revision}`;
export const about = ({ townHall, kind, layoutType }: Post) =>
    [townHall && `Town Hall ${townHall}`, kind === "base" && (layoutType === "WB" ? "War base" : "Home village")].filter(Boolean).join(" · ");
export const reportReasons = {
    broken_link: "Broken link",
    mismatched_image: "Screenshot doesn't match",
    abuse: "Inappropriate content",
};
export const REVIEW_TINT = { reported: "overflow-clip bg-amber-500/10", hidden: "overflow-clip bg-red-500/10" };
export const halls = Array.from({ length: 19 }, (_, i) => ({ label: `TH ${19 - i}`, value: String(19 - i) }));
