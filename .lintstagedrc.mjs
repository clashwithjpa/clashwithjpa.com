/** @type {import("lint-staged").Config} */
export default {
    "*.{js,cjs,mjs,ts,cts,mts,svelte}": ["oxlint --fix --no-error-on-unmatched-pattern", "prettier --write"],
    "*.{json,jsonc,md,yml,yaml,css,html}": ["prettier --write"],
};
