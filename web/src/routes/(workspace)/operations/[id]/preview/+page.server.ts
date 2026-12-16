import type { PageServerLoad } from "./$types";
import { requireOperationsRole, loadOperationsDraft } from "#lib/server/operations.ts";
export const load: PageServerLoad = async event => {
    await requireOperationsRole(event, "operator");
    return { draft: await loadOperationsDraft(event, event.params.id) };
};
