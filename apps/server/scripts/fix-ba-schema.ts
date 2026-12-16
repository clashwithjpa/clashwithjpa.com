import { readFileSync, writeFileSync } from "fs";
import { resolve } from "path";

const schemaPath = resolve(import.meta.dirname, "../src/lib/db/schema/ba-auth.ts");

// Re-applied after every `ba:generate`, which rewrites the schema wholesale.
const patches = [
    {
        name: ".unique() on accountId",
        find: /accountId:\s*text\("account_id"\)\.notNull\(\)(?!\.unique)/,
        replace: 'accountId: text("account_id").notNull().unique()',
    },
    {
        // Sound only because `referenceId` always names a user in our config. The plugin can also point it at an organization.
        name: "cascade from apikey.referenceId to user",
        find: /referenceId:\s*text\("reference_id"\)\.notNull\(\)(?!\s*\.references)/,
        replace: 'referenceId: text("reference_id")\n            .notNull()\n            .references(() => user.id, { onDelete: "cascade" })',
    },
];

try {
    let content = readFileSync(schemaPath, "utf-8");
    let changed = false;

    for (const { name, find, replace } of patches) {
        if (!find.test(content)) {
            console.log(`✓ ${name} already applied`);
            continue;
        }
        content = content.replace(find, replace);
        changed = true;
        console.log(`✓ applied ${name}`);
    }

    if (changed) writeFileSync(schemaPath, content);
} catch (error) {
    console.error("Error fixing schema:", error);
    process.exit(1);
}
