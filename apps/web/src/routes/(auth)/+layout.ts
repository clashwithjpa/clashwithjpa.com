import { authClient, loadUser } from "#lib/auth.js";
import { navigationFor, type Features } from "#lib/components/shell/nav.js";
import type { Permissions } from "#lib/guard.js";
import { jpaPermsForRole, statement } from "@repo/auth-shared";
import { getUserFeatures } from "@repo/clashofclans-client";
import { redirect } from "@sveltejs/kit";
import type { LayoutLoad } from "./$types";

export const load: LayoutLoad = async ({ url }) => {
    // Table cells use the mono font first when their data arrives, so fetch it while the session loads.
    void document.fonts.load('1em "JetBrains Mono Variable"');

    const flags = getUserFeatures({}).then(
        ({ data }) => data?.data,
        () => undefined,
    );
    const user = await loadUser();

    if (!user) {
        const signInResult = await authClient.signIn.social({ provider: "discord", callbackURL: url.href });
        redirect(303, signInResult.data?.url ?? "/", { external: ["https://discord.com"] });
    }

    const held = new Set(jpaPermsForRole(user.role));
    const permissions = Object.fromEntries(statement.jpa.map((perm) => [perm, held.has(perm)])) as Permissions;

    const { applicationsEnabled = false, cwlEnabled = false } = (await flags) ?? {};
    const features: Features = { applicationsEnabled, cwlEnabled };

    return { user, permissions, features, ...navigationFor(permissions, features, !!user.apiAccess) };
};
