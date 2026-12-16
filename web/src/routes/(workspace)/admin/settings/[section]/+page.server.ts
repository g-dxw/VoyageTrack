import type { PageServerLoad } from "./$types";
import type { Category } from "#lib/models/category.ts";
import type { Subcategory } from "#lib/models/subcategory.ts";
import { Collection } from "#lib/util/api_util.ts";
import { operationsHeaders } from "#lib/server/operations.ts";
import { requireSiteAdmin, siteSection } from "#lib/server/site_settings.ts";
import { PUBLIC_TIANDITU_KEY } from "$app/env/private";
import { error } from "@sveltejs/kit";

export const load: PageServerLoad = async (event) => {
    event.setHeaders(operationsHeaders);
    const section = siteSection(event.params.section);
    const config = await requireSiteAdmin(event, true);
    const base = { section, config, hasDeploymentKey: Boolean(PUBLIC_TIANDITU_KEY?.trim()) };
    if (section !== "categories") return { ...base, categories: [], subcategories: [] };
    try {
        const { pb } = event.locals;
        const [categories, subcategories] = await Promise.all([
            pb.collection(Collection.categories).getFullList<Category>({ sort: "name", requestKey: null }),
            pb.collection(Collection.subcategories).getFullList<Subcategory>({ sort: "category,name", requestKey: null }),
        ]);
        return { ...base, categories, subcategories };
    } catch {
        error(503, "site-settings-unavailable");
    }
};
