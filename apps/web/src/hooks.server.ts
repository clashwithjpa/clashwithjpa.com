import type { Handle } from "@sveltejs/kit/hooks";
import loader from "./loader.html?raw";

const CLASH = /\/clash-(regular|bold)\.[\w-]+\.woff2$/;
const RUBIK = /\/rubik-latin-wght-normal\.[\w-]+\.woff2$/;

// Only runs at build time. The 200.html shell has no route and mostly serves the dashboard, which never uses the Clash font.
export const handle: Handle = ({ event, resolve }) =>
    resolve(event, {
        transformPageChunk: ({ html }) => (html.includes('id="app"') ? html : html.replace("</body>", () => `${loader}</body>`)),
        preload: ({ type, path }) => type !== "font" || RUBIK.test(path) || (event.route.id !== null && CLASH.test(path)),
    });
