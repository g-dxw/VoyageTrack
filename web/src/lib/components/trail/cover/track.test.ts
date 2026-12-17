import { describe, expect, it } from "vitest";
import type { Trail } from "#lib/models/trail.ts";
import { coverGeometry, elevationProfile } from "./geometry";
import { coverMetrics, outline, readCoverTrack, useMapCover } from "./track";

const trail = { public: true, gpx: "hike.gpx", photos: [] } as unknown as Trail;
const segment = `<trkseg>
    <trkpt lat="0" lon="0"><ele>50</ele><time>2026-01-01T00:00:00Z</time></trkpt>
    <trkpt lat="0" lon="0.001"><ele>80</ele><time>2026-01-01T00:01:00Z</time></trkpt>
    <trkpt lat="0" lon="0.001"><ele>80</ele><time>2026-01-01T00:11:00Z</time></trkpt>
    <trkpt lat="0" lon="0.002"><ele>70</ele><time>2026-01-01T00:12:00Z</time></trkpt>
</trkseg>`;

describe("public route cover selection", () => {
    it("only replaces system files on public routes with geometry", () => {
        expect(useMapCover(trail)).toBe(true);
        for (const name of ["123.svg", "tb0123456789abcdef_k1.png", "tbv30123456789abcdef_k2.png"]) {
            expect(useMapCover({ ...trail, photos: [`wanderer_route_placeholder_${name}`] })).toBe(true);
        }
        expect(useMapCover(trail, "asset-id")).toBe(false);
        expect(useMapCover({ ...trail, photos: ["diagram.svg"] })).toBe(false);
        expect(useMapCover({ ...trail, photos: ["wanderer_route_placeholder_123.svg", "mine.jpg"] })).toBe(false);
        expect(useMapCover({ ...trail, public: false })).toBe(false);
        expect(useMapCover({ ...trail, gpx: undefined })).toBe(false);
    });

    it("renders a real outline without inferring measurements from a simplified path", () => {
        const track = outline({ ...trail, polyline: "_p~iF~ps|U_ulLnnqC_mqNvxq`@" })!;
        expect(coverGeometry(track).bounds).toEqual([-126.453, 38.5, -120.2, 43.252]);
        expect(coverMetrics(trail, track)).toMatchObject({ distance: "—", ascent: "—", level: 0 });
        expect(elevationProfile(track.lines)).toBeNull();
    });

    it("fits the entire detail viewport, not the card's title and statistics safe area", () => {
        const track = outline({ ...trail, polyline: "_p~iF~ps|U_ulLnnqC_mqNvxq`@" })!;
        for (const [width, height] of [[1080, 690], [390, 380], [320, 276]]) {
            const geo = coverGeometry(track, true, width, height);
            const pixels = track.lines.flat().map(([lon, lat]) => geo.project(lon, lat));
            expect(pixels.every(p => p.x > 0 && p.x <= width - 73 && p.y >= 35 && p.y <= height - 65)).toBe(true);
            const extent = (values: number[]) => Math.max(...values) - Math.min(...values);
            const usedX = extent(pixels.map(p => p.x)) / width;
            const usedY = extent(pixels.map(p => p.y)) / height;
            expect(Math.max(usedX / (1 - geo.insets.left - geo.insets.right), usedY / (1 - geo.insets.top - geo.insets.bottom))).toBeCloseTo(1);
        }
    });
});

describe("recording, route and elevation profile", () => {
    it("preserves endpoints, ignores pauses and never adds a climb, line or time between segments", () => {
        const other = `<trkseg>
            <trkpt lat="0" lon="10"><ele>900</ele><time>2026-01-02T00:00:00Z</time></trkpt>
            <trkpt lat="0" lon="10.001"><ele>905</ele><time>2026-01-02T00:00:55Z</time></trkpt>
        </trkseg>`;
        const xml = `<gpx><trk>${segment}${other}</trk></gpx>`;
        const compact = readCoverTrack(xml, 4)!;
        expect(compact.lines.map(line => line.map(p => p[0]))).toEqual([[0, .002], [10, 10.001]]);
        expect(compact.lines[1][0][3]).toBe(compact.lines[0][1][3]);
        expect(compact.distance).toBeCloseTo(333.585, 2);
        expect(compact.ascent).toBe(35);
        expect(compact.descent).toBe(10);
        expect(compact.meanElevation).toBeCloseTo(347.5);
        expect(compact.moving).toBe(175);
        expect(readCoverTrack(xml, 100)).toMatchObject({ distance: compact.distance, moving: 175, ascent: 35 });
        expect(coverGeometry(compact).path.match(/M/g)).toHaveLength(2);
        const profile = elevationProfile(compact.lines)!;
        expect(profile.stroke.match(/M/g)).toHaveLength(2);
        expect(profile.nearest(1)).toEqual(compact.lines[1][1]);
        expect(profile.nearest(.61)).toEqual(compact.lines[0][1]);
        expect(readCoverTrack(xml, 3)).toBeNull();
    });

    it("prefers explicit file motion in seconds, not elapsed time or a partial sum", () => {
        const track = `<trk><extensions><moving_time>77</moving_time></extensions>${segment}</trk>`;
        expect(readCoverTrack(`<gpx>${track}</gpx>`, 2)?.moving).toBe(77);
        expect(readCoverTrack(`<gpx>${track}<trk>${segment}</trk></gpx>`, 8)?.moving).toBe(240);
        expect(readCoverTrack(`<gpx>${track}<extensions><movingTime unit="ms">700</movingTime></extensions></gpx>`, 2)?.moving).toBe(77);
        const xml = `<gpx xmlns:t="urn:timer"><metadata><extensions><t:movingTimeSeconds unit="s">45</t:movingTimeSeconds></extensions></metadata>${track}</gpx>`;
        expect(readCoverTrack(xml, 2)?.moving).toBe(45);
    });

    it("distinguishes flat, missing and incomplete heights and unwraps routes across the dateline", () => {
        const xml = `<gpx><rte><rtept lat="10" lon="179.99"><ele>0</ele></rtept><rtept lat="10" lon="-179.99"><ele>0</ele></rtept></rte></gpx>`;
        const flat = readCoverTrack(xml, 10)!;
        expect(coverGeometry(flat).bounds[2]).toBeCloseTo(180.01);
        expect(coverMetrics(trail, flat)).toMatchObject({ ascent: "0", level: 1, duration: "—", pace: "—" });
        expect(elevationProfile(flat.lines)?.stroke).toBe("M0 50L1000 50");
        const missing = readCoverTrack(xml.replace("<ele>0</ele>", ""), 10)!;
        expect(elevationProfile(missing.lines)).toBeNull();
        expect(coverMetrics({ ...trail, duration: 3600, elevation_gain: 0 }, missing)).toMatchObject({ ascent: "—", level: 0, duration: "—" });
        const discontinuous = elevationProfile([[[1, 0, 0, 0], [2, 0, 5, 5], [3, 0, null, 10], [4, 0, 7, 15], [5, 0, 9, 20]]]);
        expect(discontinuous?.stroke.match(/M/g)).toHaveLength(2);
    });

    it("uses published values and clearly distinguishes assigned vs estimated difficulty", () => {
        const full = readCoverTrack(`<gpx><trk>${segment}</trk></gpx>`, 4)!;
        const published = { ...trail, distance: 20480, elevation_gain: 932, elevation_loss: 923, moving_duration: 19562, duration: 24120 };
        const profile = elevationProfile(full.lines, published.distance)!;
        expect(profile.metersAt(profile.nearest(1))).toBe(20480);
        expect(coverMetrics(published, full)).toEqual({
            distance: "20.48", ascent: "932", duration: "5:26:02", pace: "15:55", level: 2, authored: false,
        });
        expect(coverMetrics({ ...published, difficulty: "difficult" }, full)).toMatchObject({ level: 5, authored: true });
        expect(coverMetrics(published, { ...full, meanElevation: 3500 }).level).toBe(3);
    });
});
