import { createAccessControl } from "better-auth/plugins/access";
import { defaultStatements } from "better-auth/plugins/admin/access";

/* Listed explicitly instead of spreading `adminAc.statements`, which would also give managers impersonate and delete. */

/*
    We only have 1 resource, "jpa", with 6 permissions:
    - apply: Can apply to become a JPA member
    - cwl: Can apply for CWL and view CWL relevant information + ^ all the above
    - review: Can review JPA applications + ^ all the above
    - manage: Can manage JPA members (add, remove, etc) + ^ all the above
    - sudo: Can do everything admin-related, including site settings + ^ all the above
    - root: Reserved for the single superadmin (owner). Can promote/demote admins + ^ all the above
*/

export const statement = {
    ...defaultStatements,
    jpa: ["apply", "cwl", "review", "manage", "sudo", "root"],
} as const;

export const ac = createAccessControl(statement);

export const unverified = ac.newRole({
    jpa: ["apply"],
});

export const verified = ac.newRole({
    jpa: ["apply", "cwl"],
});

export const reviewer = ac.newRole({
    jpa: ["apply", "cwl", "review"],
});

export const manager = ac.newRole({
    jpa: ["apply", "cwl", "review", "manage"],
    // `list` is withheld: /admin/list-users filters on `email`, so it leaks addresses even with the field redacted.
    user: ["create", "get", "set-role", "ban"],
});

export const admin = ac.newRole({
    jpa: ["apply", "cwl", "review", "manage", "sudo"],
    // `update` could change any column, `set-password` could take over the superadmin, and `list` leaks emails as above.
    user: ["create", "get", "set-role", "ban", "delete"],
});

export const superadmin = ac.newRole({
    jpa: ["apply", "cwl", "review", "manage", "sudo", "root"],
    user: ["create", "list", "get", "update", "set-role", "ban", "impersonate", "impersonate-admins", "delete", "set-password"],
    session: ["list", "revoke", "delete"],
});

export const ROLES = ["unverified", "verified", "reviewer", "manager", "admin", "superadmin"] as const;
export type Role = (typeof ROLES)[number];

// Users can only act on, and assign, roles strictly below their own level.
export const ROLE_LEVELS = {
    unverified: 0,
    verified: 1,
    reviewer: 2,
    manager: 3,
    admin: 4,
    superadmin: 5,
} as const satisfies Record<Role, number>;

export function roleLevel(roleStr: string | null | undefined): number {
    if (!roleStr) return ROLE_LEVELS.unverified;
    return roleStr.split(",").reduce((max, r) => Math.max(max, ROLE_LEVELS[r.trim() as Role] ?? -1), -1);
}

export type JpaPermission = (typeof statement.jpa)[number];

// The role ladder is cumulative, so a level maps to a prefix of `statement.jpa`. Unknown roles get nothing.
export function jpaPermsForRole(roleStr: string | null | undefined): JpaPermission[] {
    return statement.jpa.slice(0, roleLevel(roleStr) + 1);
}

// -1 for anything unknown, so a stray scope never outranks a real one.
export function permLevel(perm: string | null | undefined): number {
    return perm ? (statement.jpa as readonly string[]).indexOf(perm) : -1;
}

export function maxPermLevel(perms: readonly string[] | null | undefined): number {
    return (perms ?? []).reduce((max, perm) => Math.max(max, permLevel(perm)), -1);
}

export function jpaPermsUpTo(perm: string): JpaPermission[] {
    return statement.jpa.slice(0, permLevel(perm) + 1);
}
