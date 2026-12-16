import { operationsHeaders, requireOperationsRole } from "#lib/server/operations.ts";
import type { PageServerLoad } from "./$types";

// Keep the exact redirect URI registered with external providers and validated by Go.
export const load: PageServerLoad = async (event) => {
    await requireOperationsRole(event, "operator");
    event.setHeaders({ ...operationsHeaders, "referrer-policy": "no-referrer" });
};
