import { ROLE_LEVELS, roleLevel } from "@repo/auth-shared";
import { error } from "@sveltejs/kit";
import type { PageLoad } from "./$types";

export const load: PageLoad = async ({ parent }) => {
    const { user } = await parent();
    // Advisory only, the server enforces both checks.
    if (!user.apiAccess) error(403, "API access is not enabled for your account. Ask an admin to enable it.");
    if (roleLevel(user.role) < ROLE_LEVELS.verified) error(403, "Your account must be verified before you can manage API keys.");
};
