import { config } from "@/lib/config";
import * as Sentry from "@sentry/node";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "./schema";

const pool = new Pool({
    connectionString: config.JPA_DATABASE_URL,
    statement_timeout: 30_000,
    query_timeout: 30_000,
});

// Without a listener, a dropped idle connection crashes the server.
pool.on("error", (error) => Sentry.captureException(error));

export const db = drizzle({ client: pool, schema });
