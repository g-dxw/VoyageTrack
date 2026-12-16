import { error } from "@sveltejs/kit";
import { loadPersonalDraft } from "#lib/server/operations.ts";
import type { PageServerLoad } from "./$types";

export const load: PageServerLoad = async (event) => {
    const { locals, params } = event;
    if (!locals.user?.id || !locals.pb.authStore.isValid || locals.pb.authStore.record?.id !== locals.user.id ||
        !/^[a-zA-Z0-9]{15}$/.test(params.id) || !(await event.parent()).isOwnProfile) {
        error(404, "operations_not_found");
    }
    return { draft: await loadPersonalDraft(event, params.id) };
};
