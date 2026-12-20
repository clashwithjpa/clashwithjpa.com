import type { GetCommunityPostsResponse } from "@repo/clashofclans-client";

export type Post = GetCommunityPostsResponse["data"]["posts"][number];
export type Army = NonNullable<Post["army"]>;
export const reportReasons = {
    broken_link: "Broken link",
    mismatched_image: "Screenshot doesn't match",
    abuse: "Inappropriate content",
};
export const halls = Array.from({ length: 19 }, (_, i) => ({ label: `TH ${19 - i}`, value: String(19 - i) }));
