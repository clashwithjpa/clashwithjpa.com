/**
 * `importOrder` mirrors VS Code's "Organize Imports", so the editor and `pnpm format` agree.
 *
 * @type {import("prettier").Config}
 */
const config = {
    tabWidth: 4,
    printWidth: 150,
    plugins: ["@ianvs/prettier-plugin-sort-imports"],
    importOrder: ["^[#$]", "^[@]", "^[a-z]", "^[~]", "^[.]"],
    // Side-effect imports stay put, since their order can matter. Stylesheets are the exception.
    importOrderSafeSideEffects: ["^.*\\.css$"],
    overrides: [
        {
            files: ["*.yml", "*.yaml"],
            options: {
                tabWidth: 2,
            },
        },
    ],
};

export default config;
