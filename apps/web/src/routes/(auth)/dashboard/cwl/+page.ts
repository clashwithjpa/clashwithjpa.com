import { requirePermission } from "#lib/guard.js";
import { getUserFeatures } from "@repo/clashofclans-client";
import { error } from "@sveltejs/kit";
import type { PageLoad } from "./$types";

export const load: PageLoad = async ({ parent }) => {
    await requirePermission(parent, "cwl");
    const features = await getUserFeatures({});
    if (!features.data?.data.cwlEnabled) error(403, "CWL is currently disabled.");
    return { layout: "flush" as const };
};
