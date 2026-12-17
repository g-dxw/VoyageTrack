import { error } from "@sveltejs/kit";
import type { PageLoad } from "./$types";
import type { ListResult, RecordModel } from "pocketbase";
import type { Trail } from "#lib/models/trail.ts";
import { categories_index } from "#lib/stores/category_store.ts";
import { orderedCatalog } from "#lib/models/site_settings.ts";
import { plazaQuery } from "#lib/components/publishing/plaza_query.ts";

export const load: PageLoad = async ({ url, fetch, parent, data }) => {
    const [catalog, {siteSettings}] = await Promise.all([categories_index(fetch), parent()]);
    const categories = orderedCatalog(catalog, siteSettings.categories.categories).filter(item => item.visible);
    const query = plazaQuery(url, categories);
    const params = new URLSearchParams({ page: String(query.page), perPage: "12", sort: query.sort, filter: query.filter, expand: "author,category" });
    const response = await fetch(`/api/v1/trail?${params}`);
    if (!response.ok) error(response.status >= 400 && response.status <= 599 ? response.status : 503, "publishing-plaza-unavailable");
    const trails: ListResult<Trail & RecordModel> = await response.json();
    // The database query always includes public=true, including authenticated visitors.
    trails.items = trails.items.filter(trail => trail.public === true);
    // Approval updates the trail summary and cover in the same transaction.
    // Reserve full article and gallery downloads for the detail view.
    return { trails, categories, query, regions: data?.regions ?? null };
};
