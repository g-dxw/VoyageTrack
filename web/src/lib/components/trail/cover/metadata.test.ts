import { afterEach, describe, expect, it, vi } from "vitest";
import type { Trail } from "#lib/models/trail.ts";
import { coverByline, lookupCoverRegion } from "./metadata";

afterEach(() => vi.unstubAllGlobals());

describe("map cover byline", () => {
    it("respects authored locations and omits missing fields instead of using the upload date or a record ID", () => {
        const trail = { location: "四川省成都市", created: "2026-12-17", author: "abcde1234567890" } as Trail;
        expect(coverByline(trail, "other")).toBe("四川省成都市");
        expect(coverByline({ ...trail, location: "", date: "2025-01-11" }, "成都市, 四川省")).toBe("四川省成都市 · 2025-01-11");
        expect(coverByline({ ...trail, location: "" })).toBe("");
    });

    it("uses the local start area without repeating a municipality or replacing an authored caption", () => {
        const trail = { region_province: "重庆市", region_city: "重庆市", region_district: "江津区" } as Trail;
        expect(coverByline(trail)).toBe("重庆市江津区");
        expect(coverByline({ ...trail, location: "柏林镇" })).toBe("柏林镇");
        expect(coverByline({ ...trail, region_province: "福建省", region_city: "厦门市", region_district: "思明区" })).toBe("福建省厦门市");
    });

    it("only requests a rounded location once for nearby visible covers, and tolerates lookup failures", async () => {
        const request = vi.fn().mockResolvedValueOnce(Response.json({ features: [{ properties: {
            address: { state: "重庆市", city: "北碚区", country: "中国", road: "Not part of the byline" },
        } }] })).mockRejectedValueOnce(new Error("offline"));
        vi.stubGlobal("fetch", request);
        const first = lookupCoverRegion(29.8281363, 106.4337021);
        expect(lookupCoverRegion(29.828, 106.43)).toBe(first);
        expect(await first).toBe("北碚区, 重庆市");
        expect(request).toHaveBeenCalledOnce();
        expect(request.mock.calls[0][0]).toBe("/api/v1/geocoding/reverse?lat=29.83&lon=106.43");
        expect(await lookupCoverRegion(30, 110)).toBe("");
    });
});
