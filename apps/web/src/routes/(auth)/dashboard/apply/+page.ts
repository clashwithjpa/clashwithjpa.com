import { requirePermission } from "#lib/guard.js";
import { getUserFeatures } from "@repo/clashofclans-client";
import { error } from "@sveltejs/kit";
import type { PageLoad } from "./$types";

export const load: PageLoad = async ({ parent }) => {
    const { permissions } = await requirePermission(parent, "apply");
    const features = await getUserFeatures({});
    if (!features.data?.data.applicationsEnabled) error(403, "Applications are currently disabled.");
    return { layout: "flush" as const, canAddExternal: permissions.cwl };
};
