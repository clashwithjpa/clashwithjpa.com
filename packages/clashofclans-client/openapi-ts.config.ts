import { defineConfig } from "@hey-api/openapi-ts";

export default defineConfig({
    input: "http://localhost:3000/openapi.json",
    output: {
        path: "./src/gen",
        postProcess: ["prettier"],
        // Vite's dev SSR loads this package through Node, which needs explicit `.ts` extensions.
        importFileExtension: ".ts",
    },
    plugins: ["@hey-api/typescript", { name: "@hey-api/client-fetch", includeInEntry: true }, "@hey-api/sdk", "zod"],
});
