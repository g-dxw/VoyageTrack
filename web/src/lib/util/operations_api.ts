import type { z } from "zod";
import {
    PermissionsSchema, DraftSchema, DraftListSchema, ReviewSchema, ReviewListSchema, PublicationSchema, LegacyTrailListSchema,
    PersonalPublicationSchema, PersonalTrackSchema, PersonalTrackListSchema, type AssetCategory, type ArticleDocument, type Draft,
} from "#lib/models/operations.ts";

type RequestFetch = typeof fetch;
type Query = Record<string, string | number | undefined>;
export class OperationsAPIError extends Error {
    constructor(public status: number, public code: string) { super(code); this.name = "OperationsAPIError"; }
}
export function operationsErrorKey(cause: unknown): string {
    if (cause instanceof OperationsAPIError) {
        if (cause.status === 409 && cause.code === "operations_asset_locked") return "operations-media-locked";
        if (cause.status === 409 && cause.code === "operations_asset_in_use") return "operations-media-in-use";
        if (cause.code === "operations_review_pending") return "operations-pending-readonly";
        if (cause.status === 409) return "operations-error-conflict";
        if (cause.status === 401) return "operations-error-session";
        if (cause.status === 403) return "operations-error-permission";
        if (cause.status === 413) return "operations-error-file-size";
        if (cause.status === 400 || cause.status === 415 || cause.status === 422) return "operations-error-invalid";
    }
    return "operations-error-generic";
}
async function request<T>(path: string, schema: z.ZodType<T>, init: RequestInit = {}, f: RequestFetch = fetch): Promise<T> {
    let response: Response;
    try { response = await f(`/api/v1/operations/${path}`, { ...init, cache: "no-store" }); }
    catch { throw new OperationsAPIError(503, "operations_unavailable"); }
    if (!response.ok) {
        let code = "operations_unavailable";
        try { const value: unknown = await response.json(); if (value && typeof value === "object" && "message" in value && typeof value.message === "string" && /^operations_[a-z_]+$/.test(value.message)) code = value.message; } catch { /* Use a safe stable fallback. */ }
        throw new OperationsAPIError(response.status, code);
    }
    const parsed = schema.safeParse(await response.json());
    if (!parsed.success) throw new OperationsAPIError(503, "operations_invalid_response");
    return parsed.data;
}
const body = (value: unknown, method = "POST"): RequestInit => ({ method, headers: { "content-type": "application/json" }, body: JSON.stringify(value) });
const query = (value: Query = {}) => {
    const params = new URLSearchParams();
    for (const [key, item] of Object.entries(value)) if (item !== undefined && String(item) !== "") params.set(key, String(item));
    return params.size ? `?${params}` : "";
};
const id = encodeURIComponent;
export const getOperationsPermissions = (f?: RequestFetch) => request("permissions", PermissionsSchema, {}, f);
export const listPersonalTracks = (page = 1, f?: RequestFetch) => request(`personal-tracks${query({ page })}`, PersonalTrackListSchema, {}, f);
export const listPersonalPublications = (trailIds: string[], f?: RequestFetch) =>
    request(`personal-publications${query({ trails: trailIds.join(",") })}`, PersonalPublicationSchema.array(), {}, f);
export const personalTrackURL = (trackId: string) => `/api/v1/operations/personal-tracks/${id(trackId)}/track`;
export function savePersonalTrack(name: string, file: File, f?: RequestFetch) {
    const form = new FormData();
    form.set("name", name);
    form.set("file", file);
    return request("personal-tracks", PersonalTrackSchema, { method: "POST", body: form }, f);
}
export const deletePersonalTrack = (trackId: string, f?: RequestFetch) =>
    request(`personal-tracks/${id(trackId)}`, PersonalTrackSchema.pick({ id: true }), { method: "DELETE" }, f);
export const startPersonalDraft = (trackId: string, f?: RequestFetch) =>
    request(`personal-tracks/${id(trackId)}/draft`, PersonalTrackSchema.pick({ id: true }), body({}), f);
type DraftRef = string | Pick<Draft, "id" | "personal">;
const draftPath = (draft: DraftRef) => typeof draft === "string" ? `drafts/${id(draft)}` :
    `${draft.personal ? "personal-drafts" : "drafts"}/${id(draft.id)}`;
export const draftTrackURL = (draft: DraftRef) => `/api/v1/operations/${draftPath(draft)}/track`;
export const listDrafts = (value?: Query, f?: RequestFetch) => request(`drafts${query(value)}`, DraftListSchema, {}, f);
export const listLegacyTrails = (value?: Query, f?: RequestFetch) => request(`legacy-trails${query(value)}`, LegacyTrailListSchema, {}, f);
export const createDraft = (input: {name?: string; trailId?: string} = {}, f?: RequestFetch) => request("drafts", DraftSchema, body(input), f);
export const readDraft = (draft: DraftRef, f?: RequestFetch) => request(draftPath(draft), DraftSchema, {}, f);
export function saveDraft(draft: DraftRef, input: {revision: number; name: string; document: ArticleDocument}, f?: RequestFetch, route?: File) {
    if (!route) return request(draftPath(draft), DraftSchema, body(input, "PUT"), f);
    const form = new FormData();
    form.set("changes", JSON.stringify(input));
    form.set("file", route);
    return request(draftPath(draft), DraftSchema, { method: "PUT", body: form }, f);
}
export function uploadTrack(draftId: string, revision: number, file: File, f?: RequestFetch) {
    const form = new FormData(); form.set("revision", String(revision)); form.set("file", file);
    return request(`drafts/${id(draftId)}/track`, DraftSchema, { method: "POST", body: form }, f);
}
export function uploadAsset(draft: DraftRef, revision: number, file: File, category: AssetCategory, title: string, caption: string, f?: RequestFetch) {
    const form = new FormData(); form.set("revision", String(revision)); form.set("file", file); form.set("category", category); form.set("title", title); form.set("caption", caption);
    return request(`${draftPath(draft)}/assets`, DraftSchema, { method: "POST", body: form }, f);
}
export const updateAsset = (draft: DraftRef, assetId: string, input: {revision: number; category: AssetCategory; title: string; caption: string; waypoint?: string}, f?: RequestFetch) => request(`${draftPath(draft)}/assets/${id(assetId)}`, DraftSchema, body(input, "PATCH"), f);
export const deleteAsset = (draft: DraftRef, assetId: string, revision: number, f?: RequestFetch) => request(`${draftPath(draft)}/assets/${id(assetId)}?revision=${revision}`, DraftSchema, { method: "DELETE" }, f);
export const submitDraft = (draft: DraftRef, revision: number, f?: RequestFetch) => request(`${draftPath(draft)}/submit`, DraftSchema, body({revision}), f);
export const listReviews = (value?: Query, f?: RequestFetch) => request(`reviews${query(value)}`, ReviewListSchema, {}, f);
export const readReview = (reviewId: string, f?: RequestFetch) => request(`reviews/${id(reviewId)}`, ReviewSchema, {}, f);
export const decideReview = (reviewId: string, input: {revision: number; decision: "approve" | "return"; reason?: string}, f?: RequestFetch) => request(`reviews/${id(reviewId)}/decision`, ReviewSchema, body(input), f);
export async function readPublishedArticle(trailId: string, f?: RequestFetch) {
    try { return await request(`published/${id(trailId)}`, PublicationSchema, {}, f); }
    catch (cause) { if (cause instanceof OperationsAPIError && cause.status === 404) return null; throw cause; }
}
