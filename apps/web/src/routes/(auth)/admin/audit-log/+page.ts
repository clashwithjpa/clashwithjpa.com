import { requirePermission } from "#lib/guard.js";
import { errorMessage } from "#lib/utils.js";
import { getAuditLogAround } from "@repo/clashofclans-client";
import type { PageLoad } from "./$types";

export const load: PageLoad = async ({ parent, url }) => {
    await requirePermission(parent, "sudo");

    const id = Number(url.searchParams.get("event"));
    if (!Number.isSafeInteger(id) || id < 1) return {};
    try {
        const { data, error, response } = await getAuditLogAround({ path: { id } });
        if (data) return { jump: { id, ...data.data } };
        return { linkIssue: response?.status === 404 ? "It's no longer in the log" : errorMessage(error) };
    } catch (e) {
        return { linkIssue: errorMessage(e) };
    }
};
