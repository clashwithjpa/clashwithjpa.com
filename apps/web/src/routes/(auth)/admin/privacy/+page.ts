import { requirePermission } from "#lib/guard.js";
import { getPrivacy } from "@repo/clashofclans-client";
import type { PageLoad } from "./$types";

export const load: PageLoad = async ({ parent }) => {
    await requirePermission(parent, "root");
    const { data: privacy } = await getPrivacy({ throwOnError: true });
    return { layout: "fill" as const, privacy };
};
