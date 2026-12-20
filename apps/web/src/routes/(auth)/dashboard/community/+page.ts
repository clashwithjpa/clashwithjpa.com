import { error } from "@sveltejs/kit";
import type { PageLoad } from "./$types";

export const load: PageLoad = async ({ parent }) => {
    const { permissions } = await parent();
    if (!permissions.cwl) error(403, "Verify your account to access Community.");
    return { canReview: permissions.review };
};
