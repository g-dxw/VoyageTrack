import { describe, expect, it, vi } from "vitest";
import { load } from "./+page";

vi.mock("#lib/stores/category_store.ts", () => ({ categories_index: async () => [] }));

describe("public plaza list", () => {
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
