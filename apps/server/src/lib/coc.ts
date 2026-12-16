import { config } from "@/lib/config";
import { ClashOfClansAPI } from "@repo/clashofclans-api";

export const cocClient = new ClashOfClansAPI({
    baseUrl: config.PUBLIC_COC_API_BASE_URI,
    apiToken: config.JPA_COC_API_TOKEN,
    redisUrl: config.JPA_REDIS_URL,
    cacheTTL: 120,
    rateLimit: {
        maxTokens: 30,
        refillRate: 30,
    },
});
