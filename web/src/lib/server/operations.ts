import type PocketBase from "pocketbase";
import { ClientResponseError } from "pocketbase";
import { error, isHttpError, redirect, type RequestEvent } from "@sveltejs/kit";
import type { z } from "zod";
import { PermissionsSchema, DraftSchema, DraftListSchema, ReviewSchema, ReviewListSchema, type Permissions } from "#lib/models/operations.ts";

export const operationsHeaders = { "cache-control": "private, no-store", vary: "Cookie, Authorization" };
export async function operationsPermissions(pb: PocketBase): Promise<Permissions> {
    try { return PermissionsSchema.parse(await pb.send("/operations/permissions", { method: "GET", requestKey: null })); }
    catch { error(503, "operations_unavailable"); }
}
export async function requireOperationsRole(event: Pick<RequestEvent, "locals" | "url">, role: "operator" | "reviewer") {
    const { locals } = event;
    if (!locals.user?.id || !locals.pb.authStore.isValid || locals.pb.authStore.record?.id !== locals.user.id) redirect(303, `/login?r=${encodeURIComponent(event.url.pathname + event.url.search)}`);
    const permissions = await operationsPermissions(locals.pb);
    if (!(role === "operator" ? permissions.canOperate : permissions.canReview)) error(403, "operations_permission_required");
    return permissions;
}
async function read<T>(event: RequestEvent, path: string, schema: z.ZodType<T>): Promise<T> {
    event.setHeaders(operationsHeaders);
    try { return schema.parse(await event.locals.pb.send(`/operations/${path}`, { method: "GET", requestKey: null })); }
    catch (cause) {
        if (isHttpError(cause)) throw cause;
        if (cause instanceof ClientResponseError && [400, 401, 403, 404, 409].includes(cause.status)) error(cause.status, typeof cause.response?.message === "string" && /^operations_[a-z_]+$/.test(cause.response.message) ? cause.response.message : "operations_unavailable");
        error(503, "operations_unavailable");
    }
}
function pagination(event: RequestEvent) {
    const params = new URLSearchParams();
    for (const key of ["page", "status", "q"]) { const value = event.url.searchParams.get(key); if (value) params.set(key, value); }
    return params.size ? `?${params}` : "";
}
export const loadOperationsDraftList = (event: RequestEvent) => read(event, `drafts${pagination(event)}`, DraftListSchema);
export const loadOperationsDraft = (event: RequestEvent, draftId: string) => read(event, `drafts/${encodeURIComponent(draftId)}`, DraftSchema);
export const loadPersonalDraft = (event: RequestEvent, draftId: string) => read(event, `personal-drafts/${encodeURIComponent(draftId)}`, DraftSchema);
export const loadOperationsReviewList = (event: RequestEvent) => read(event, `reviews${pagination(event)}`, ReviewListSchema);
export const loadOperationsReview = (event: RequestEvent, reviewId: string) => read(event, `reviews/${encodeURIComponent(reviewId)}`, ReviewSchema);
