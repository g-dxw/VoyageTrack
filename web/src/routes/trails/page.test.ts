import { describe, expect, it, vi } from "vitest";
import { load } from "./+page";
import { load as loadRegions } from "./+page.server";

vi.mock("#lib/stores/category_store.ts", () => ({ categories_index: async () => [] }));
vi.mock("#lib/server/site_settings.ts", () => ({ readSiteSettings: async () => ({
    categories: { categories: [{id: "hiddenCategory1", visible: false}], subcategories: [{id: "hiddenSubcat001", visible: false}] },
}) }));

describe("public plaza list", () => {
    it("fetches grouped areas only, with the same hidden categories as the list", async () => {
        const region = { province: "重庆市", city: "重庆市", district: "渝中区" };
        const getFullList = vi.fn().mockResolvedValue([region, { ...region }]);
        const collection = vi.fn().mockReturnValue({ getFullList });
        const result = await loadRegions({ locals: { pb: { collection } } } as unknown as Parameters<typeof loadRegions>[0]);
        expect(collection).toHaveBeenCalledWith("public_trail_regions");
        const { filter, fields } = getFullList.mock.calls[0][0];
        expect(fields).toBe("province,city,district");
        expect(filter).toContain('category != "hiddenCategory1"');
        expect(filter).toContain('subcategory != "hiddenSubcat001"');
        expect(result).toEqual({ regions: [region] });
    });

    it("renders a page from public trail summaries without downloading individual articles", async () => {
        const trails = Array.from({ length: 12 }, (_, index) => ({
            id: String(index).padStart(15, "0"), public: true, name: `Route ${index}`,
            description: "<p>Approved summary</p>", photos: ["cover.png"], thumbnail: 0,
        }));
        const fetch = vi.fn<typeof globalThis.fetch>().mockResolvedValue(Response.json({
            page: 1, perPage: 12, totalItems: 12, totalPages: 1,
            items: [...trails, { id: "private", public: false, name: "Shared only" }],
        }));
        const result = await load({ url: new URL("https://example.test/trails"), fetch, parent: async () => ({ siteSettings: {categories:{categories:[]}} }) } as unknown as Parameters<typeof load>[0]);
        expect(fetch).toHaveBeenCalledTimes(1);
        const url = new URL(String(fetch.mock.calls[0][0]), "https://example.test");
        expect(url.pathname).toBe("/api/v1/trail");
        expect(url.searchParams.get("filter")).toContain("public = true");
        expect(result).toMatchObject({ trails: { items: trails } });
    });
});
