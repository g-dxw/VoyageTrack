import { defaultSiteSettings } from "#lib/models/site_settings.ts";
import type { RequestEvent } from "@sveltejs/kit";
import { describe, expect, it, vi } from "vitest";
import { POST } from "./+server";

describe("batch search", () => {
    it.each([undefined, { id: "owner" }])("applies one site configuration to every trail query for %j", async user => {
        const multiSearch = vi.fn(async (_body: unknown) => ({ results: [] }));
        const send = vi.fn(async () => ({ ...defaultSiteSettings(), categories: {
            categories: [{ id: "hiddenclass0001", visible: false }],
            subcategories: [{ id: "hiddensubcat001", visible: false }],
        } }));
        const event = { request: new Request("http://localhost/api/v1/search/multi", { method: "POST", body: JSON.stringify({
            queries: [{ indexUid: "trails", q: "Bern", filter: "public = true" }, { indexUid: "trails", q: "" }, { indexUid: "actors", q: "Bern" }],
        }) }), locals: { user, ms: { multiSearch },
            pb: { send } } } as unknown as RequestEvent;
        await POST(event);
        const body = multiSearch.mock.calls[0][0] as any;
        expect(body.federation).toBeUndefined();
        for (const query of body.queries.slice(0, 2)) {
            expect(query.filter).toContain("(category_id IS NULL OR category_id NOT IN ['hiddenclass0001'])");
            expect(query.filter).toContain("(subcategory_id IS NULL OR subcategory_id NOT IN ['hiddensubcat001'])");
        }
        expect(body.queries[2]).toEqual({ indexUid: "actors", q: "Bern" });
        expect(send).toHaveBeenCalledTimes(1);
        expect(send).toHaveBeenCalledWith("/site/settings", expect.anything());
    });
});
