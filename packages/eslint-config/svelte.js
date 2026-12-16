import svelte from "eslint-plugin-svelte";
import ts from "typescript-eslint";
import { baseConfig } from "./base.js";

/** @type {import("eslint").Linter.Config[]} */
export const svelteConfig = ts.config(...baseConfig, ...svelte.configs["flat/recommended"], ...svelte.configs["flat/prettier"], {
    // `.svelte.ts` modules go through svelte-eslint-parser too, which needs the TypeScript parser handed to it.
    files: ["**/*.svelte", "**/*.svelte.ts", "**/*.svelte.js"],
    languageOptions: {
        parserOptions: {
            parser: ts.parser,
        },
    },
    rules: {
        // A bare value inside `$effect` is how you register it as a dependency in Svelte 5.
        "@typescript-eslint/no-unused-expressions": "off",

        // Our Maps, Sets and Dates are all local temporaries, never reactive state.
        "svelte/prefer-svelte-reactivity": "off",

        // `resolve()` only matters once the app is served from a base path, which it isn't. Turn this back on if that ever changes.
        "svelte/no-navigation-without-resolve": "off",
    },
});
