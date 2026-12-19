import { publicOrigin } from "#lib/server/http.ts";
import { error, isHttpError, json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { operationsHeaders, operationsPermissions } from "#lib/server/operations.ts";
import { FileTooLargeError, fromFile } from "#lib/util/gpx_util.ts";
import { withParseSlot } from "#lib/server/parse_slot.ts";
import { coverProfile } from "#lib/server/cover_profile.ts";
import { AssetMetadataSchema, DecisionSchema, SaveDraftSchema } from "#lib/models/operations.ts";
import { z } from "zod";

const LIMIT = 20 * 1024 * 1024;
const revision = z.object({ revision: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER) });
const create = z.object({ name: z.string().max(255).optional(), trailId: z.string().length(15).optional() });
const startPublication = z.object({}).strict();
const memberPaths: Record<string, RegExp> = {
    GET: /^(?:personal-publications|personal-tracks(?:\/[a-zA-Z0-9]{15}\/track)?|personal-drafts\/[a-zA-Z0-9]{15}(?:\/track)?)$/,
    POST: /^(?:personal-tracks(?:\/[a-zA-Z0-9]{15}\/draft)?|personal-drafts\/[a-zA-Z0-9]{15}\/(?:assets|submit))$/,
    PUT: /^personal-drafts\/[a-zA-Z0-9]{15}$/,
    PATCH: /^personal-drafts\/[a-zA-Z0-9]{15}\/assets\/[a-zA-Z0-9]{15}$/,
    DELETE: /^(?:personal-tracks\/[a-zA-Z0-9]{15}|personal-drafts\/[a-zA-Z0-9]{15}\/assets\/[a-zA-Z0-9]{15})$/,
};
const validPath = /^(permissions|legacy-trails|drafts(?:\/[a-zA-Z0-9]{15}(?:\/(?:track|submit|assets(?:\/[a-zA-Z0-9]{15})?))?)?|reviews(?:\/[a-zA-Z0-9]{15}(?:\/(?:decision|track))?)?|published\/[a-zA-Z0-9]{15}|assets\/[a-zA-Z0-9]{15}\/[^/\\]+)$/;
const handler: RequestHandler = async event => {
    try {
        const method = event.request.method;
        // A cover is a projection of the same owner's file, not a public trail lookup.
        const requested = event.params.path ?? "";
        const cover = method === "GET" && /^(?:personal-tracks|drafts)\/[a-zA-Z0-9]{15}\/cover$/.test(requested);
        const path = cover ? requested.replace(/\/cover$/, "/track") : requested;
        const personal = memberPaths[method]?.test(path);
        const personalUpload = method === "POST" && path === "personal-tracks";
        if (!personal && (!validPath.test(path) || path.split("/").some(part => part === "." || part === ".."))) error(404, "operations_not_found");
        const mutating = !["GET", "HEAD"].includes(method);
        if ((personal || mutating || cover) && (!event.locals.user?.id || !event.locals.pb.authStore.isValid || event.locals.pb.authStore.record?.id !== event.locals.user.id)) error(401, "operations_auth_required");
        if (mutating) {
            const origin = event.request.headers.get("origin");
            const bearer = event.request.headers.has("authorization");
            if ((origin && origin !== publicOrigin(event.url)) || (!origin && !bearer)) error(403, "operations_invalid_origin");
            if (!personal) {
                const permissions = await operationsPermissions(event.locals.pb);
                if (!(path.startsWith("reviews") ? permissions.canReview : permissions.canOperate)) error(403, "operations_permission_required");
            }
        }
        const target = new URL(`/operations/${path.split("/").map(encodeURIComponent).join("/")}`, event.locals.pb.baseURL);
        const queryKeys = path === "personal-publications" ? ["trails"] : ["page", "status", "q", "revision"];
        for (const key of queryKeys) { const value = event.url.searchParams.get(key); if (value !== null) target.searchParams.set(key, value); }
        const headers = new Headers();
        if (event.locals.pb.authStore.isValid) headers.set("authorization", event.locals.pb.authStore.token);
        let requestBody: BodyInit | undefined;
        if (mutating && method !== "DELETE") {
            const type = event.request.headers.get("content-type")?.split(";", 1)[0].toLowerCase();
            const routeEdit = method === "PUT" && /^(?:personal-)?drafts\/[a-zA-Z0-9]{15}$/.test(path) && type === "multipart/form-data";
            if (personal && !routeEdit && type !== (personalUpload || path.endsWith("/assets") ? "multipart/form-data" : "application/json")) error(400, "operations_invalid_request");
            const length = Number(event.request.headers.get("content-length") ?? "0");
            if (Number.isFinite(length) && length > LIMIT + 1024 * 1024) error(413, "operations_file_too_large");
            if (type === "multipart/form-data") {
                const form = await event.request.formData().catch(cause => {
                    if (isHttpError(cause)) throw cause;
                    error(400, "operations_invalid_request");
                });
                const file = form.get("file");
                if (!(file instanceof File) || file.size === 0 || form.getAll("file").length !== 1) error(400, "operations_file_required");
                if (file.size > LIMIT) error(413, "operations_file_too_large");
                if (routeEdit) {
                    const changes = form.get("changes");
                    if (typeof changes !== "string" || new TextEncoder().encode(changes).byteLength > 1024 * 1024 ||
                        form.getAll("changes").length !== 1 || [...form.keys()].some(key => key !== "file" && key !== "changes") ||
                        !/\.gpx$/i.test(file.name)) error(400, "operations_invalid_request");
                    let value: unknown;
                    try { value = JSON.parse(changes); } catch { error(400, "operations_invalid_request"); }
                    const parsed = SaveDraftSchema.safeParse(value);
                    if (!parsed.success) error(400, "operations_invalid_request");
                    form.set("changes", JSON.stringify(parsed.data));
                } else if (personalUpload) {
                    if (!/\.(gpx|fit|tcx|kml|kmz)$/i.test(file.name)) error(400, "operations_invalid_track");
                    const name = form.get("name");
                    if (typeof name !== "string" || !name.trim() || name.length > 255 || form.getAll("name").length !== 1 ||
                        [...form.keys()].some(key => key !== "file" && key !== "name")) error(400, "operations_invalid_request");
                } else if (!/^\d+$/.test(String(form.get("revision") ?? ""))) error(400, "operations_invalid_revision");
                if (personalUpload || path.endsWith("/track")) {
                    let converted: Awaited<ReturnType<typeof fromFile>>;
                    try {
                        converted = await withParseSlot(async () => {
                            try { return await fromFile(file); }
                            catch (cause) {
                                if (cause instanceof FileTooLargeError) error(413, "operations_file_too_large");
                                error(400, "operations_invalid_gpx");
                            }
                        });
                    } catch (cause) {
                        if (isHttpError(cause)) throw cause;
                        error(503, "operations_unavailable");
                    }
                    if (converted.gpxFile.size > LIMIT) error(413, "operations_file_too_large");
                    const name = personalUpload ? "track" : file.name.replace(/\.[^.]+$/, "");
                    form.set("file", converted.gpxFile, `${name}.gpx`);
                }
                requestBody = form;
            } else if (type === "application/json") {
                const text = await event.request.text();
                if (new TextEncoder().encode(text).byteLength > 1024 * 1024) error(413, "operations_invalid_request");
                let value: unknown;
                try { value = JSON.parse(text); } catch { error(400, "operations_invalid_request"); }
                const schema = path.endsWith("/draft") ? startPublication : path === "drafts" ? create : path.endsWith("/decision") ? DecisionSchema : path.endsWith("/submit") ? revision : path.includes("/assets/") ? AssetMetadataSchema : SaveDraftSchema;
                const parsed = schema.safeParse(value);
                if (!parsed.success) error(400, "operations_invalid_request");
                headers.set("content-type", "application/json");
                requestBody = JSON.stringify(parsed.data);
            } else error(400, "operations_invalid_request");
        }
        const response = await event.fetch(target, { method, headers, body: requestBody, redirect: "error" });
        if (!response.ok) {
            let message = "operations_unavailable";
            try { const value: unknown = await response.json(); if (value && typeof value === "object" && "message" in value && typeof value.message === "string" && /^operations_[a-z_]+$/.test(value.message)) message = value.message; } catch { /* Stable public error only. */ }
            return json({ message }, { status: [400, 401, 403, 404, 409, 413, 415, 422].includes(response.status) ? response.status : 503, headers: operationsHeaders });
        }
        if (cover) return json(await coverProfile(response, LIMIT), { headers: operationsHeaders });
        const output = new Headers(operationsHeaders);
        for (const key of ["content-type", "content-length", "content-disposition", "content-security-policy", "x-content-type-options"]) { const value = response.headers.get(key); if (value) output.set(key, value); }
        return new Response(response.body, { status: response.status, headers: output });
    } catch (cause) {
        if (isHttpError(cause)) return json({ message: cause.body.message }, { status: cause.status, headers: operationsHeaders });
        return json({ message: "operations_unavailable" }, { status: 503, headers: operationsHeaders });
    }
};
export const GET = handler;
export const POST = handler;
export const PUT = handler;
export const PATCH = handler;
export const DELETE = handler;
