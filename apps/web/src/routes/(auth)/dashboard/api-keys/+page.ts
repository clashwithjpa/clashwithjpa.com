import { authClient } from "#lib/auth.js";
import { ROLE_LEVELS, roleLevel } from "@repo/auth-shared";
import { error } from "@sveltejs/kit";
import type { PageLoad } from "./$types";

export const load: PageLoad = async () => {
    const session = await authClient.getSession();
    const user = session.data?.user;

    if (!user) {
        throw error(401, "Unauthorized");
    }

    // Advisory only, the server enforces both checks.
    if (!user.apiAccess) {
        throw error(403, "API access is not enabled for your account. Ask an admin to enable it.");
    }

    if (roleLevel(user.role) < ROLE_LEVELS.verified) {
        throw error(403, "Your account must be verified before you can manage API keys.");
    }

    return { session };
};
