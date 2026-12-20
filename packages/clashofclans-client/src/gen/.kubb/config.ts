import type { ClientConfig } from "./core.ts";
import { serializePath } from "./serializers/path.ts";
import { serializeQuery } from "./serializers/query.ts";

/**
 * The config `client.ts` starts with: what this spec needs from the runtime.
 */
export const defaultConfig: ClientConfig = { baseURL: "http://localhost:3000", serializer: { query: serializeQuery, path: serializePath } };
