import { trails_show } from "#lib/stores/trail_store.ts";
import { remoteContentError } from "#lib/util/remote_content_error.ts";
import { APIError } from "#lib/util/api_util.ts";
import { OperationsAPIError, readPublishedArticle } from "#lib/util/operations_api.ts";
import { error } from "@sveltejs/kit";

export async function loadTrailViewer({ params, fetch, url }: {
    params: { handle: string; id: string };
    fetch: typeof globalThis.fetch;
    url: URL;
}) {
    try {
        const trail = await trails_show(params.id, params.handle, url.searchParams.get("share") ?? undefined, true, fetch);
        const publication = trail.public ? await readPublishedArticle(params.id, fetch) : null;
        return { trail, publication };
    } catch (cause) {
        if (cause instanceof APIError && cause.status === 422) {
            const { message, ...properties } = remoteContentError(cause);
            error(cause.status, message, properties);
        }
        if (cause instanceof APIError || cause instanceof OperationsAPIError) error(cause.status, cause.status === 404 ? "Not found" : "publishing-route-unavailable");
        error(503, "publishing-route-unavailable");
    }
}
