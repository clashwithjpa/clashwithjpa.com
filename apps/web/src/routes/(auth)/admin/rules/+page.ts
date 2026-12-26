import { requirePermission } from "#lib/guard.js";
import { getRules } from "@repo/clashofclans-client";
import type { PageLoad } from "./$types";

export const load: PageLoad = async ({ parent }) => {
    await requirePermission(parent, "sudo");
    const { data: rules } = await getRules({ throwOnError: true });
    return { layout: "fill" as const, rules };
};
