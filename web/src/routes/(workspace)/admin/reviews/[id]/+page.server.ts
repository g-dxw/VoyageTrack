import type { PageServerLoad } from "./$types";
import { loadOperationsReview, requireOperationsRole } from "#lib/server/operations.ts";
export const load: PageServerLoad = async event => {
    await requireOperationsRole(event, "reviewer");
    return {review:await loadOperationsReview(event,event.params.id)};
};
