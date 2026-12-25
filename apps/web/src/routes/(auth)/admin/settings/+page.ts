import { requirePermission } from "#lib/guard.js";
import type { PageLoad } from "./$types";

export const load: PageLoad = async ({ parent }) => {
    const { permissions } = await requirePermission(parent, "sudo");
    return { isSuperadmin: permissions.root };
};
