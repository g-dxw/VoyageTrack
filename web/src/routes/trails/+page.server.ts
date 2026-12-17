import { withTrailPreferencePocketBaseFilter } from "#lib/server/category_preference_filter.ts";
import type { PlazaRegion } from "#lib/components/publishing/plaza_query.ts";
import type { PageServerLoad } from "./$types";

// The view groups public routes by region and category, not by the current page.
// Exclude hidden categories before combining identical paths for the selector.
export const load: PageServerLoad = async (event) => {
    try {
        const filter = await withTrailPreferencePocketBaseFilter(event);
        const rows = await event.locals.pb.collection("public_trail_regions").getFullList<PlazaRegion>({
            filter, fields: "province,city,district", sort: "province,city,district,id",
        });
        const paths = new Map(rows.map(row => [[row.province, row.city, row.district].join("/"), row]));
        return { regions: [...paths.values()] };
    } catch {
        // A temporarily unavailable region catalog shouldn't take down the plaza.
        return { regions: null };
    }
};
