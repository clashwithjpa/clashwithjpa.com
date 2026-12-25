import type { Role } from "@repo/auth-shared";

export { ROLE_LEVELS, roleLevel, ROLES, type Role } from "@repo/auth-shared";

export const ROLE_CONFIG: Record<Role, { label: string }> = {
    unverified: { label: "Unverified" },
    verified: { label: "Verified" },
    reviewer: { label: "Reviewer" },
    manager: { label: "Manager" },
    admin: { label: "Admin" },
    superadmin: { label: "Superadmin" },
};
