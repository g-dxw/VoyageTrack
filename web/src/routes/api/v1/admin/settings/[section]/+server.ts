import { json, isHttpError } from "@sveltejs/kit";
import { ClientResponseError } from "pocketbase";
import { publicOrigin } from "#lib/server/http.ts";
import { operationsHeaders as headers } from "#lib/server/operations.ts";
import { requireSiteAdmin, siteSection } from "#lib/server/site_settings.ts";
import type { RequestHandler } from "./$types";

export const PUT: RequestHandler = async (event) => {
    const failure = (status: number) =>
        json({ message: status === 409 ? "site-conflict" : "site-save-error" }, { status, headers });
    try {
        const section = siteSection(event.params.section);
        await requireSiteAdmin(event);
        const { request } = event;
        if (request.headers.get("origin") !== publicOrigin(event.url)) return failure(403);
        if (request.headers.get("content-type")?.split(";")[0].trim() !== "application/json") return failure(400);
        const body = await request.text();
        if (new TextEncoder().encode(body).length > 131072) return failure(413);
        // Go validates the exact section document and rechecks the grant inside the transaction.
        const saved = await event.locals.pb.send(`/site/settings/${section}`, {
            method: "PUT",
            body,
            headers: { "Content-Type": "application/json" },
            requestKey: null,
        });
        return json({ revision: saved.revision }, { headers });
    } catch (cause) {
        if (
            (cause instanceof ClientResponseError || isHttpError(cause)) &&
            [400, 401, 403, 404, 409, 413].includes(cause.status)
        )
            return failure(cause.status);
        return failure(503);
    }
};
