/** @type {import("lint-staged").Config} */
export default {
    "*.{js,cjs,mjs,ts,cts,mts,svelte}": ["oxlint --fix --no-error-on-unmatched-pattern", "oxfmt --no-error-on-unmatched-pattern"],
    "*.{json,jsonc,md,yml,yaml,toml,css,html}": ["oxfmt --no-error-on-unmatched-pattern"],
};
