import type { JpaPermission } from "@repo/auth-shared";
import { error } from "@sveltejs/kit";

export type Permissions = Record<JpaPermission, boolean>;

/** Display only, the server checks every request. */
export async function requirePermission<T extends { permissions: Permissions }>(parent: () => Promise<T>, permission: JpaPermission): Promise<T> {
    const data = await parent();
    if (!data.permissions[permission]) error(401, "Unauthorized");
    return data;
}
