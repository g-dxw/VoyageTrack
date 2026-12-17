import { describe, expect, it, vi } from "vitest";
import { GET } from "./+server";

vi.mock("#lib/server/gpx_field_limit.ts", () => ({ gpxFieldLimit: async () => 64 * 1024 }));

const id = "trail0000000001";
function request(record = {}, xml = "", trailId = id) {
    const getOne = vi.fn().mockResolvedValue({ id, public: true, gpx: "walk.gpx", photos: [], ...record });
    const fetch = vi.fn().mockResolvedValue(new Response(xml));
    const event = { params: { id: trailId }, locals: { pb: { collection: () => ({ getOne }) } }, fetch };
    return { getOne, fetch, run: () => GET(event as unknown as Parameters<typeof GET>[0]) };
}

describe("public cover profile", () => {
    it("returns only sampled geometry and metrics, never source metadata or a reusable public cache", async () => {
        const pts = Array.from({ length: 500 }, (_, i) => `<trkpt lat="1" lon="${i / 1000}"><ele>${i}</ele></trkpt>`);
        const { run, fetch } = request({}, `<gpx><metadata><name>secret</name></metadata><wpt lat="1" lon="2"><name>secret</name></wpt><trk><trkseg>${pts.join("")}</trkseg></trk></gpx>`);
        const response = await run();
        expect(fetch).toHaveBeenCalledWith(`/api/v1/files/trails/${id}/walk.gpx`);
        expect(response.headers.get("Cache-Control")).toBe("private, no-store");
        const data = await response.json();
        expect(Object.keys(data).sort()).toEqual(["ascent", "descent", "distance", "lines", "meanElevation", "moving"]);
        expect(data.lines[0]).toHaveLength(480);
        expect(data.lines[0].at(-1)).toEqual([.499, 1, 499, data.distance]);
        expect(JSON.stringify(data)).not.toContain("secret");
    });

    it.each([{ public: false }, { photos: ["manual.jpg"] }, { gpx: "../other.gpx" }, { gpx: "" }])(
        "rejects ineligible records before fetching the GPX: %j", async record => {
            const { run, fetch } = request(record);
            await expect(run()).rejects.toMatchObject({ status: 404 });
            expect(fetch).not.toHaveBeenCalled();
        });

    it("validates IDs and respects record access before fetching files", async () => {
        const invalid = request({}, "", "../other");
        await expect(invalid.run()).rejects.toMatchObject({ status: 404 });
        expect(invalid.getOne).not.toHaveBeenCalled();
        const denied = request();
        denied.getOne.mockRejectedValue(new Error("denied"));
        await expect(denied.run()).rejects.toMatchObject({ status: 404 });
        expect(denied.fetch).not.toHaveBeenCalled();
    });

    it("bounds actual bytes even without a Content-Length and rejects malformed GPX", async () => {
        await expect(request({}, "山".repeat(24000)).run()).rejects.toMatchObject({ status: 413 });
        await expect(request({}, "<gpx><trk>").run()).rejects.toMatchObject({ status: 422 });
        await expect(request({}, "<gpx/>").run()).rejects.toMatchObject({ status: 422 });
    });
});
