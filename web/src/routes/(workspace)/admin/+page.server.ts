import { error, redirect } from "@sveltejs/kit";
import { ClientResponseError } from "pocketbase";
import { operationsHeaders } from "#lib/server/operations.ts";
import { DraftListSchema, ReviewListSchema } from "#lib/models/operations.ts";
import { HomepageFeaturedConfigSchema } from "#lib/models/api/homepage_featured_schema.ts";
import type { PageServerLoad } from "./$types";

export const load: PageServerLoad = async ({ locals, parent, setHeaders }) => {
    setHeaders(operationsHeaders);
    const { pb, user } = locals;
    if (!user?.id || !pb.authStore.isValid || pb.authStore.record?.id !== user.id) redirect(303, "/login?r=/admin");
    const { operationsPermissions: access, homepageEditorUserID, siteAdminUserID, siteSettingsUnavailable, operationsPermissionError } = await parent();
    const operate = access.userId === user.id && access.canOperate;
    const review = access.userId === user.id && access.canReview;
    const featured = homepageEditorUserID === user.id;
    if (!operate && !review && !featured && siteAdminUserID !== user.id) {
        if (operationsPermissionError || siteSettingsUnavailable) error(503, "operations_unavailable");
        error(403, "operations_permission_required");
    }

    // These endpoints also check the specific grant on each request. Keep full
    // draft documents, submission snapshots and private media out of layout data.
    const read = (path: string) => pb.send(path, { method: "GET", requestKey: null });
    try {
        const [drafts, pending, selection] = await Promise.all([
            operate ? read("/operations/drafts").then(data => DraftListSchema.parse(data)) : null,
            review ? read("/operations/reviews?status=pending").then(data => ReviewListSchema.parse(data)) : null,
            featured ? read("/homepage/admin/featured").then(data => HomepageFeaturedConfigSchema.parse(data)) : null,
        ]);
        return {
            recent: drafts && {
                count: drafts.totalItems,
                items: drafts.items.slice(0, 6).map(({ id, name, updated, status }) => ({ id, name, updated, status })),
            },
            pending: pending && {
                count: pending.totalItems,
                items: pending.items.slice(0, 6).map(({ id, ownerName, snapshot }) => ({ id, ownerName, name: snapshot.name })),
            },
            featuredCount: selection?.items.length ?? null,
        };
    } catch (cause) {
        if (cause instanceof ClientResponseError) {
            if (cause.status === 401) redirect(303, "/login?r=/admin");
            if (cause.status === 403) error(403, "operations_permission_required");
        }
        error(503, "operations_unavailable");
    }
};
