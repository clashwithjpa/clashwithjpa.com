/** The boundary for API keys, shared by `betterAuthMiddleware` and the published /openapi.json so the two can't disagree. */

export const API_KEY_ALLOWED_PREFIXES = ["/community", "/coc", "/admin", "/analytics", "/manage", "/rules", "/privacy"] as const;

/** Denials win over the allowlist. /api/auth must stay here, or a stolen key could mint keys, ban users or revoke sessions. */
export const API_KEY_DENIED_PREFIXES = ["/api/auth", "/user", "/upload", "/api-keys"] as const;

function matchesPrefix(path: string, prefix: string): boolean {
    // Segment boundary, so "/user" never matches "/users".
    return path === prefix || path.startsWith(`${prefix}/`);
}

export function isApiKeyAllowedPath(path: string): boolean {
    if (API_KEY_DENIED_PREFIXES.some((prefix) => matchesPrefix(path, prefix))) return false;
    return API_KEY_ALLOWED_PREFIXES.some((prefix) => matchesPrefix(path, prefix));
}
