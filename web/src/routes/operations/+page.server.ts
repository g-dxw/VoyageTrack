import type { PageServerLoad } from "./$types";
import { loadOperationsDraftList, requireOperationsRole } from "#lib/server/operations.ts";

export const load: PageServerLoad = async event => {
    await requireOperationsRole(event, "operator");
    return { drafts: await loadOperationsDraftList(event) };
};
