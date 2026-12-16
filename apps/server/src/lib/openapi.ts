import { describeRoute as baseDescribeRoute, type DescribeRouteOptions } from "hono-openapi";

/** `Public` only means no role is needed, some of those still need a signed-in user. Colours mirror the web app's RoleBadge. */
export const API_ROLES = {
    Public: { name: "Public" },
    Verified: { name: "Verified", color: "#22c55e" },
    Reviewer: { name: "Reviewer", color: "#a855f7" },
    Manager: { name: "Manager", color: "#3b82f6" },
    Admin: { name: "Admin", color: "#eab308" },
    Superadmin: { name: "Superadmin", color: "#ef4444" },
} as const;

export type ApiRole = keyof typeof API_ROLES;

/** hono-openapi's types have no slot for `x-` extensions, so `x-badges` needs the cast in here. */
export function describeRoute({ role, ...spec }: DescribeRouteOptions & { role: ApiRole }) {
    return baseDescribeRoute({
        ...spec,
        ...({ "x-badges": [API_ROLES[role]] } as Partial<DescribeRouteOptions>),
    });
}
