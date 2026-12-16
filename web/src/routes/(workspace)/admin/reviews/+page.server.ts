import type { PageServerLoad } from "./$types";
import { loadOperationsReviewList, requireOperationsRole } from "#lib/server/operations.ts";
export const load: PageServerLoad = async event => {
    await requireOperationsRole(event, "reviewer");
    return {reviews:await loadOperationsReviewList(event)};
};
