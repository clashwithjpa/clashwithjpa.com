import { PUBLIC_SERVER_URL } from "$app/env/public";
import { apiKeyClient } from "@better-auth/api-key/client";
import { ac, admin, manager, reviewer, superadmin, unverified, verified } from "@repo/auth-shared";
import { adminClient, inferAdditionalFields } from "better-auth/client/plugins";
import { createAuthClient } from "better-auth/svelte";

export const authClient = createAuthClient({
    baseURL: PUBLIC_SERVER_URL,
    plugins: [
        inferAdditionalFields({
            user: {
                discordUsername: { type: "string" },
                apiAccess: { type: "boolean" },
            },
        }),
        apiKeyClient(),
        adminClient({
            ac,
            roles: {
                admin,
                unverified,
                verified,
                reviewer,
                manager,
                superadmin,
            },
            defaultRole: "unverified",
            adminRoles: ["superadmin"],
        }),
    ],
});

export async function loadUser() {
    const session = authClient.useSession();
    const { isPending, refetch } = session.get();
    if (!isPending) await refetch();

    return new Promise<typeof authClient.$Infer.Session.user | null>((resolve) => {
        const stop = session.subscribe(({ data, isPending, isRefetching }) => {
            if (isPending || isRefetching) return;
            resolve(data?.user ?? null);
            queueMicrotask(() => stop());
        });
    });
}

export const AUTH_POPUP_CHANNEL = "jpa:auth-popup";
export type AuthPopupMessage = { type: "signed-in" } | { type: "error"; error: string };

function popupFeatures() {
    const width = 500;
    const height = 750;
    const left = Math.round(window.screenX + (window.outerWidth - width) / 2);
    const top = Math.round(window.screenY + (window.outerHeight - height) / 2);
    return `popup,width=${width},height=${height},left=${left},top=${top}`;
}

/** Call it straight from a click handler, because browsers only allow popups during the user's gesture. */
export async function signInWithDiscord() {
    const returnTo = window.location.href;
    // An installed app's popup can open in the phone's browser, which can't report back.
    const installed = matchMedia("(display-mode: standalone)").matches;
    const popup = installed ? null : window.open("", "jpa-discord-sign-in", popupFeatures());
    if (!popup) return authClient.signIn.social({ provider: "discord", callbackURL: returnTo });

    // The provider's pages can sever window.opener, so the callback page reports over a BroadcastChannel instead of postMessage.
    const channel = new BroadcastChannel(AUTH_POPUP_CHANNEL);
    channel.onmessage = (event: MessageEvent<AuthPopupMessage>) => {
        channel.close();
        if (event.data.type === "signed-in") authClient.useSession().get().refetch();
    };

    const landing = `${window.location.origin}/auth/popup`;
    const { data, error } = await authClient.signIn.social({
        provider: "discord",
        callbackURL: landing,
        errorCallbackURL: landing,
        disableRedirect: true,
    });
    if (error || !data?.url) {
        channel.close();
        popup.close();
        return;
    }
    popup.location.href = data.url;
}
