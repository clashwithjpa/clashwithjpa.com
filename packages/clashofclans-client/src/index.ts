export { client, isResponseError } from "./gen/.kubb/client.ts";
export * from "./gen/sdk.ts";
export type * from "./gen/types.ts";

// Keep the web app's camel-cased API names independent of the OpenAPI operation IDs.
export {
    getCOCClan as getCocClan,
    getCOCClanCurrentWar as getCocClanCurrentWar,
    getCOCClanMembers as getCocClanMembers,
    getCOCPlayer as getCocPlayer,
    getFWAClanPoints as getFwaClanPoints,
    getJPAClanRequirements as getJpaClanRequirements,
    getJPAClans as getJpaClans,
    getJPACwlClans as getJpaCwlClans,
} from "./gen/sdk.ts";
export type {
    CreateAdminClanOptions as CreateAdminClanData,
    GetAdminUsersOptions as GetAdminUsersData,
    GetAuditLogOptions as GetAuditLogData,
    GetCOCClanCurrentWarResponse as GetCocClanCurrentWarResponse,
    GetCOCClanResponse as GetCocClanResponse,
    GetCOCPlayerResponse as GetCocPlayerResponse,
    GetFWAClanPointsResponse as GetFwaClanPointsResponse,
    GetJPAClanRequirementsResponse as GetJpaClanRequirementsResponse,
    UpdateAdminClanOptions as UpdateAdminClanData,
} from "./gen/types.ts";
