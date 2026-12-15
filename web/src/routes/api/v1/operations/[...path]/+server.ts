import { publicOrigin } from "#lib/server/http.ts";
import { error, isHttpError, json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { operationsHeaders, operationsPermissions } from "#lib/server/operations.ts";
import { fromFile } from "#lib/util/gpx_util.ts";
import { AssetMetadataSchema, DecisionSchema, SaveDraftSchema } from "#lib/models/operations.ts";
import { z } from "zod";

const LIMIT = 20 * 1024 * 1024;
const revision = z.object({ revision: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER) });
const create = z.object({ name: z.string().max(255).optional(), trailId: z.string().length(15).optional() });
const validPath = /^(permissions|legacy-trails|drafts(?:\/[a-zA-Z0-9]{15}(?:\/(?:track|submit|assets(?:\/[a-zA-Z0-9]{15})?))?)?|reviews(?:\/[a-zA-Z0-9]{15}(?:\/(?:decision|track))?)?|published\/[a-zA-Z0-9]{15}|assets\/[a-zA-Z0-9]{15}\/[^/\\]+)$/;
const handler: RequestHandler = async event => {
    try {
        const path = event.params.path ?? "";
        if (!validPath.test(path) || path.split("/").some(part => part === "." || part === "..")) error(404, "operations_not_found");
        const method = event.request.method;
        const mutating = !["GET", "HEAD"].includes(method);
        if (mutating) {
            if (!event.locals.user?.id || !event.locals.pb.authStore.isValid) error(401, "operations_auth_required");
            const origin = event.request.headers.get("origin");
            const bearer = event.request.headers.has("authorization");
            if ((origin && origin !== publicOrigin(event.url)) || (!origin && !bearer)) error(403, "operations_invalid_origin");
            const permissions = await operationsPermissions(event.locals.pb);
            if (!(path.startsWith("reviews") ? permissions.canReview : permissions.canOperate)) error(403, "operations_permission_required");
        }
        const target = new URL(`/operations/${path.split("/").map(encodeURIComponent).join("/")}`, event.locals.pb.baseURL);
        for (const key of ["page", "status", "q", "revision"]) { const value = event.url.searchParams.get(key); if (value !== null) target.searchParams.set(key, value); }
        const headers = new Headers();
        if (event.locals.pb.authStore.isValid) headers.set("authorization", event.locals.pb.authStore.token);
        let requestBody: BodyInit | undefined;
        if (mutating && method !== "DELETE") {
            const type = event.request.headers.get("content-type")?.split(";", 1)[0].toLowerCase();
            const length = Number(event.request.headers.get("content-length") ?? "0");
            if (Number.isFinite(length) && length > LIMIT + 1024 * 1024) error(413, "operations_file_too_large");
            if (type === "multipart/form-data") {
                const form = await event.request.formData();
                const file = form.get("file");
                if (!(file instanceof Blob) || file.size === 0) error(400, "operations_file_required");
                if (file.size > LIMIT) error(413, "operations_file_too_large");
                if (!/^\d+$/.test(String(form.get("revision") ?? ""))) error(400, "operations_invalid_revision");
                if (path.endsWith("/track")) {
                    let converted: Awaited<ReturnType<typeof fromFile>>;
                    try { converted = await fromFile(file); } catch { error(400, "operations_invalid_gpx"); }
                    if (converted.gpxFile.size > LIMIT) error(413, "operations_file_too_large");
                    const name = file instanceof File ? file.name.replace(/\.[^.]+$/, "") : "track";
                    form.set("file", converted.gpxFile, `${name}.gpx`);
                }
                requestBody = form;
            } else if (type === "application/json") {
                const text = await event.request.text();
                if (new TextEncoder().encode(text).byteLength > 1024 * 1024) error(413, "operations_invalid_request");
                let value: unknown;
                try { value = JSON.parse(text); } catch { error(400, "operations_invalid_request"); }
                const schema = path === "drafts" ? create : path.endsWith("/decision") ? DecisionSchema : path.endsWith("/submit") ? revision : path.includes("/assets/") ? AssetMetadataSchema : SaveDraftSchema;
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
