import { describe, expect, it, vi } from "vitest";
import { load } from "./+page.server";

function fixture(search = "") {
    const fetch = vi.fn(async () => new Response(JSON.stringify({ page: 2, perPage: 12, totalItems: 13, totalPages: 2, items: [{ id: "own-trail", name: "Mountain", public: false, distance: 15000, elevation_gain: 800 }] }), { headers: { "content-type": "application/json" } }));
    const send = vi.fn(async () => ({ canOperate: true, canReview: false }));
    const event = {
        url: new URL(`https://voyagetrack.example/operations/new${search}`),
        locals: { user: { id: "operator" }, pb: { authStore: { isValid: true, record: { id: "operator" } }, send } },
        setHeaders: vi.fn(), fetch,
    };
    return { event, fetch, send, run: () => load(event as unknown as Parameters<typeof load>[0]) };
}

describe("operator existing track import page", () => {
    it("checks the operator role before loading private track candidates", async () => {
        const f = fixture();
        f.send.mockResolvedValue({ canOperate: false, canReview: true });
        await expect(f.run()).rejects.toMatchObject({ status: 403 });
        expect(f.fetch).not.toHaveBeenCalled();
    });

    it("redirects an expired session before loading any candidates", async () => {
        const f = fixture("?trailId=private-track");
        f.event.locals.pb.authStore.isValid = false;
        await expect(f.run()).rejects.toMatchObject({ status: 303 });
        expect(f.send).not.toHaveBeenCalled();
        expect(f.fetch).not.toHaveBeenCalled();
    });

    it("keeps search and paging while passing no owner override from the browser", async () => {
        const f = fixture("?legacyQ=lake&legacyPage=2&owner=another-user&trailId=own-trail");
        const result = await f.run();
        expect(f.fetch).toHaveBeenCalledWith("/api/v1/operations/legacy-trails?q=lake&page=2", expect.anything());
        expect(result).toMatchObject({ legacyError: "", trailId: "own-trail", legacyTrails: { page: 2, totalItems: 13 } });
        expect(f.event.setHeaders).toHaveBeenCalledWith({ "cache-control": "private, no-store", vary: "Cookie, Authorization" });
    });

    it("shows an explicit retry error instead of presenting a failed import source as an empty library", async () => {
        const f = fixture();
        f.fetch.mockRejectedValue(new Error("internal service address and secret"));
        expect(await f.run()).toMatchObject({ legacyTrails: null, legacyError: "operations-error-generic" });
    });
});
