/** @type {import("lint-staged").Config} */
export default {
    "*.{js,cjs,mjs,ts,cts,mts,svelte,json,jsonc,md,yml,yaml,css,html}": ["prettier --write"],
    // pnpm doesn't hoist eslint to the root, so `pnpm exec eslint` can't resolve it from here.
    "apps/web/**/*.{js,ts,svelte}": ["apps/web/node_modules/.bin/eslint --fix"],
    "apps/server/**/*.{js,ts}": ["apps/server/node_modules/.bin/eslint --fix"],
    "packages/clashofclans-api/**/*.{js,ts}": ["packages/clashofclans-api/node_modules/.bin/eslint --fix"],
};
