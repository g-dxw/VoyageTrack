import type { PageServerLoad } from "./$types";
import { requireOperationsRole, operationsHeaders } from "#lib/server/operations.ts";
import { listLegacyTrails, operationsErrorKey } from "#lib/util/operations_api.ts";

export const load: PageServerLoad = async event => {
    await requireOperationsRole(event, "operator");
    event.setHeaders(operationsHeaders);
    try {
        const legacyTrails = await listLegacyTrails({ q: event.url.searchParams.get("legacyQ") ?? undefined, page: event.url.searchParams.get("legacyPage") ?? undefined }, event.fetch);
        return { legacyTrails, legacyError: "", trailId: event.url.searchParams.get("trailId") ?? "" };
    } catch (cause) {
        return { legacyTrails: null, legacyError: operationsErrorKey(cause), trailId: event.url.searchParams.get("trailId") ?? "" };
    }
};
