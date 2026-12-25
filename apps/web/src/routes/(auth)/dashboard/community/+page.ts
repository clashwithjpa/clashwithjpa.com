import { errorMessage } from "#lib/utils.js";
import { getCommunityPostsAround } from "@repo/clashofclans-client";
import { error } from "@sveltejs/kit";
import type { PageLoad } from "./$types";

export const load: PageLoad = async ({ parent, url }) => {
    const { permissions } = await parent();
    if (!permissions.cwl) error(403, "Verify your account to access Community.");

    const id = Number(url.searchParams.get("post"));
    if (!Number.isSafeInteger(id) || id < 1) return { canReview: permissions.review };
    try {
        const response = await getCommunityPostsAround({ path: { id } });
        const kind = response.data?.data.posts.find((post) => post.id === id)?.kind;
        if (response.data && kind) return { canReview: permissions.review, jump: { id, kind, ...response.data.data } };
        const gone = response.response?.status === 404;
        return { canReview: permissions.review, linkIssue: gone ? "It was hidden or deleted" : errorMessage(response.error) };
    } catch (e) {
        return { canReview: permissions.review, linkIssue: errorMessage(e) };
    }
};
