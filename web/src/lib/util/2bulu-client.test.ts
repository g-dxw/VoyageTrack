import { afterEach, describe, expect, it, vi } from "vitest";
import { buluErrorKey, fetch2buluFile } from "./2bulu-client";

afterEach(() => vi.unstubAllGlobals());

describe("2bulu link import", () => {
    it("turns shared text into a GPX file for the existing upload flow", async () => {
        const fetchMock = vi.fn().mockResolvedValue(Response.json({ gpx: "<gpx/>", fileName: "route.gpx" }));
        vi.stubGlobal("fetch", fetchMock);
        const file = await fetch2buluFile("分享 https://2bulu.com/track/track_detail.htm?trackId=123&utm_source=app");
        expect(file.name).toBe("route.gpx");
        expect(await file.text()).toBe("<gpx/>");
        expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({ url: "https://2bulu.com/track/track_detail.htm?trackId=123" });
    });
    it("rejects invalid links and exposes actionable service errors", async () => {
        const fetchMock = vi.fn().mockResolvedValue(Response.json({ code: "authentication_required" }, { status: 422 }));
        vi.stubGlobal("fetch", fetchMock);
        await expect(fetch2buluFile("https://example.com/")).rejects.toThrow("invalid_url");
        expect(fetchMock).not.toHaveBeenCalled();
        await expect(fetch2buluFile("https://2bulu.com/track/t-123.htm")).rejects.toThrow("authentication_required");
        expect(buluErrorKey(new Error("authentication_required"))).toBe("bulu-error-authentication_required");
    });
});
