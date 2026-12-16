import { defaultSiteSettings } from "#lib/models/site_settings.ts";
import type { RequestEvent } from "@sveltejs/kit";
import { describe, expect, it, vi } from "vitest";
import { POST } from "./+server";

const bounds = { northEast: { lat: 49, lng: 11 }, southWest: { lat: 45, lng: 5 } };
const hits = [
    { id: "first", _geo: { lat: 47, lng: 7 }, bounding_box_diagonal: 100 },
    { id: "second", _geo: { lat: 47, lng: 8 }, bounding_box_diagonal: 200 },
];

function setup(zoom = 11) {
    const site = defaultSiteSettings();
    site.categories.categories.push({id:"hiddenclass0001", visible:false});
    site.map.mapClusteringMaxZoom = zoom;
    const multiSearch = vi.fn(async (_body: any) => ({ results: [
        { hits, estimatedTotalHits: 2 },
    ] }));
    const event = {
        request: new Request("http://localhost/api/v1/search/trails/cluster", {
            method: "POST",
            body: JSON.stringify({ ...bounds, zoom: 14, q: "Bern", filterText: "public = true AND category_id = 'hiking' AND _geoRadius(47, 8, 25000)" }),
        }),
        locals: {
            user: { id: "user1" },
            ms: { multiSearch },
            settings: { behavior: { mapClusteringMaxZoom: 0 } },
            pb: { send: vi.fn(async () => site) },
        },
    } as unknown as RequestEvent;
    return { event, multiSearch };
}

describe("native map search", () => {
    it("uses the site zoom threshold instead of legacy personal values", async () => {
        const { event } = setup(16);
        const result = await (await POST(event)).json();
        expect(result.features.map((f:any) => f.properties.is_large)).toEqual([false, false]);
        expect(event.locals.pb.send).toHaveBeenCalledOnce();
    });
    it("fetches only viewport markers with the same text and access constraints", async () => {
        const { event, multiSearch } = setup();
        const result = await (await POST(event)).json();
        expect(multiSearch).toHaveBeenCalledOnce();
        const { queries } = multiSearch.mock.calls[0][0];
        expect(queries).toHaveLength(1);
        for (const query of queries) {
            expect(query.q).toBe("Bern");
            expect(query.filter).toContain("public = true AND category_id = 'hiking' AND _geoRadius(47, 8, 25000)");
            expect(query.filter).toContain("(category_id IS NULL OR category_id NOT IN ['hiddenclass0001'])");
        }
        expect(queries[0].filter).toContain("max_lat >= 45 AND min_lat <= 49 AND max_lon >= 5 AND min_lon <= 11");
        expect(queries[0].limit).toBe(10000);
        expect(result.totalHits).toBe(2);
        expect(result.features.map((feature: any) => feature.properties.id).sort()).toEqual(["first", "second"]);
    });

});
