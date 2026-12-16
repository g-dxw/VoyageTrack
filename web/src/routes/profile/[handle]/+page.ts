import type { ListFilter } from "#lib/models/list.ts";
import { profile_lists_index, profile_feed_index } from "#lib/stores/profile_store.ts";
import { error } from "@sveltejs/kit";
import type { PageLoad } from "./$types";

export const load: PageLoad = async ({ params, fetch }) => {
    if (!params.handle) {
        error(404, "Not found");
    }

    const filter: ListFilter = {
        q: "",
        author: "",
        shared: true,
        public: true,
        sort: "created",
        sortOrder: "+",
    };

    // A list search outage must not hide the profile's activity (or vice versa).
    const [lists, feed] = await Promise.all([
        profile_lists_index(params.handle, filter, 1, 6, fetch).catch(() => null),
        profile_feed_index(params.handle, 1, 10, fetch).catch(() => null),
    ]);
    return { lists: lists?.items ?? null, feed };
};
