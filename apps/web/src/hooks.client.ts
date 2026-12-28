import { authClient } from "#lib/auth.js";
import { watchInstall } from "#lib/utils/install.svelte.js";
import { dev } from "$app/env";
import { PUBLIC_SENTRY_DSN, PUBLIC_SENTRY_SPOTLIGHT, PUBLIC_SERVER_URL } from "$app/env/public";
import { client } from "@repo/clashofclans-client";
import * as Sentry from "@sentry/sveltekit";
import type { ClientInit, HandleClientError } from "@sveltejs/kit/hooks";

const identityHeaders = { deny: ["forwarded", "-ip", "remote-", "via", "-user"] };

Sentry.init({
    dsn: PUBLIC_SENTRY_SPOTLIGHT ? undefined : PUBLIC_SENTRY_DSN,
    spotlight: PUBLIC_SENTRY_SPOTLIGHT,
    sampleRate: 1,
    tracesSampleRate: 1,
    // GlitchTip stores transactions but silently drops the spans v11 streams by default.
    traceLifecycle: "static",
    // v11 sends user info, cookies and request bodies unless told otherwise, so keep the restrictive v10 baseline outside dev.
    dataCollection: dev
        ? undefined
        : {
              userInfo: false,
              cookies: false,
              httpHeaders: { request: identityHeaders, response: identityHeaders },
              httpBodies: [],
              urlQueryParams: identityHeaders,
          },
    ignoreErrors: [
        /^(TypeError: )?(Failed to fetch|Load failed|NetworkError when attempting to fetch resource)/,
        /dynamically imported module|Importing a module script failed|Unable to preload CSS/,
        /__firefox__|window\.ethereum/,
    ],
    debug: false,
});

const STALE_BUILD = /dynamically imported module|Importing a module script failed|Unable to preload CSS/;
const RELOADED_KEY = "jpa:stale-build-reload";

// At most once a minute, so a chunk that's really missing can't loop reloads.
function reloadIntoNewBuild(error: unknown) {
    if (!(error instanceof Error) || !STALE_BUILD.test(error.message)) return false;
    try {
        const last = Number(sessionStorage.getItem(RELOADED_KEY) ?? 0);
        if (Date.now() - last < 60_000) return false;
        sessionStorage.setItem(RELOADED_KEY, String(Date.now()));
    } catch {
        return false;
    }
    location.reload();
    return true;
}

export const init: ClientInit = () => {
    watchInstall();
    client.setConfig({ baseURL: PUBLIC_SERVER_URL, credentials: "include" });
    // Early, or it queues behind the page's own requests.
    authClient.useSession().subscribe(() => {});
};

export const handleError: HandleClientError = ({ kind, error, event }) => {
    if (kind === "app" || kind === "framework") return error;
    if (reloadIntoNewBuild(error)) return { message: "Loading the latest version…" };

    const errorId = crypto.randomUUID();
    Sentry.captureException(error, {
        extra: { errorId, route: event.route?.id ?? null, path: event.url?.pathname ?? null },
    });

    return { message: "Whoops!", errorId };
};
