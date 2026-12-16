import { describe, expect, it } from "vitest";
import GPX from "#lib/models/gpx/gpx.ts";
import { cropRoute, geometry, measure, nearest, reverseLines, trackLines, waypointRows } from "./route_geometry";

function sample() {
    return GPX.parse(`<gpx version="1.1" creator="test"><trk>
        <trkseg>
            <trkpt lat="0" lon="0"><ele>0</ele><time>2026-01-01T10:00:00Z</time></trkpt>
            <trkpt lat="0" lon="0.01"><ele>126.5</ele><time>2026-01-01T10:10:00Z</time></trkpt>
        </trkseg><trkseg>
            <trkpt lat="0" lon="1"><ele/></trkpt><trkpt lat="0" lon="1.01"><ele>200</ele></trkpt>
        </trkseg></trk></gpx>`);
}

describe("route editing", () => {
    it("measures only recorded segments and interpolates decimal elevations without treating missing data as zero", () => {
        const route = measure(trackLines(sample()));
        expect(route.length).toBeGreaterThan(2200);
        expect(route.length).toBeLessThan(2230);
        expect(nearest(route, { lat: 0, lon: .005 })?.elevation).toBeCloseTo(63.25);
        expect(nearest(route, { lat: 0, lon: 1.005 })?.elevation).toBeUndefined();
        expect(nearest(route, { lat: 0, lon: .5 })?.offset).toBeGreaterThan(50000);
    });

    it("preserves separate segments, heights and times when cropping between samples", () => {
        const source = sample();
        const route = measure(trackLines(source));
        const cropped = cropRoute(route, route.length / 4, route.length * .75);
        const parsed = trackLines(GPX.parse(geometry(cropped, source).toString()));
        expect(parsed.map(line => line.length)).toEqual([2, 2]);
        expect(Number(parsed[0][0].ele)).toBeCloseTo(63.25);
        expect(parsed[0][0].time?.toISOString()).toBe("2026-01-01T10:05:00.000Z");
        expect(measure(parsed).length).toBeCloseTo(route.length / 2);
        expect(source.flatten()[0].$.lon).toBe(0);
    });

    it("uses the photo's time to distinguish outbound and return visits to one spot", () => {
        const [out] = trackLines(sample());
        const back = reverseLines([out])[0];
        for (const point of back) point.time = new Date(point.time!.getTime() + 600000);
        const route = measure([out, back]);
        const p = { lat: 0, lon: .005 };
        const hit = nearest(route, p, { time: new Date("2026-01-01T10:15:00Z") });
        expect(hit?.distance).toBeCloseTo(route.length * .75);
        expect(nearest(route, p, { distance: hit!.distance })?.line).toBe(1);
    });

    it("numbers visible pins in walking order without reordering article chapters or their photos", () => {
        const blocks = ["late", "hidden", "early"].map((id, i) => ({
            id, type: "waypoint" as const, title: id, assetIds: [id],
            point: { name: id, description: "", lon: .009 - i * .004, lat: 0, hidden: id === "hidden" },
        }));
        const rows = waypointRows(blocks, measure(trackLines(sample())));
        expect(rows.map(row => [row.number, row.block.id])).toEqual([[1, "early"], [0, "hidden"], [2, "late"]]);
        expect(blocks.flatMap(block => block.assetIds)).toEqual(["late", "hidden", "early"]);
    });
});
