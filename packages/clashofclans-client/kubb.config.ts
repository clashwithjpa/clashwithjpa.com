import { adapterOas } from "@kubb/adapter-oas";
import { parserTs } from "@kubb/parser-ts";
import { pluginFetch } from "@kubb/plugin-fetch";
import { pluginTs } from "@kubb/plugin-ts";
import { pluginZod } from "@kubb/plugin-zod";
import { defineConfig } from "kubb";

export default defineConfig({
    input: process.env.OPENAPI_INPUT ?? "http://localhost:3000/openapi.json",
    output: { path: "./src/gen", clean: true },
    adapter: adapterOas(),
    // Vite loads the client directly through Node during development.
    parsers: [parserTs({ extension: { ".ts": ".ts" } })],
    plugins: [
        pluginTs({ output: { path: "types.ts" }, operations: "export", enum: { type: "inlineLiteral" } }),
        pluginFetch({ output: { path: "sdk.ts" }, baseURL: "http://localhost:3000", throwOnErrorDefault: false }),
        pluginZod({ output: { path: "zod.ts" } }),
    ],
});
