import { operationsHeaders, requireOperationsRole } from "#lib/server/operations.ts";
import type { PageServerLoad } from "./$types";

export const load: PageServerLoad = async (event) => {
    await requireOperationsRole(event, "operator");
    event.setHeaders(operationsHeaders);
    // The publishing workflow rejects both direct sync and remapping existing tracks.
    return { allowDirectImports: false };
};
