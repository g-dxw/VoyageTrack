import type { PageServerLoad } from "./$types";
import { operationsHeaders, requireOperationsRole } from "#lib/server/operations.ts";
export const load: PageServerLoad = async event => {
    await requireOperationsRole(event,"reviewer");
    event.setHeaders(operationsHeaders);
    return {};
};
