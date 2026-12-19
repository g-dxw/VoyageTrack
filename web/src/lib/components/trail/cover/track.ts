import type { Trail } from "#lib/models/trail.ts";
import GPX from "#lib/models/gpx/gpx.ts";
import { parseGpxXml } from "#lib/models/gpx/parse-xml.ts";
import { parseGpxNumber } from "#lib/models/gpx/number.ts";
import GpxMetricsComputation from "#lib/models/gpx/gpx-metrics-computation.ts";
import { decodePolyline } from "#lib/util/polyline_util.ts";

// Private uploads and drafts have measurements but are not published Trail records.
export type CoverTrail = Pick<Trail,
    "name" | "public" | "id" | "gpx" | "polyline" | "distance" | "elevation_gain" | "elevation_loss" |
    "duration" | "moving_duration" | "difficulty" | "location" | "date" | "lat" | "lon" | "expand" |
    "region_province" | "region_city" | "region_district" | "description"
>;

// All coordinates are WGS84. The fourth ordinate is cumulative distance (m), not a timestamp.
export type Sample = [lon: number, lat: number, height: number | null, distance: number];
export interface CoverTrack {
    lines: Sample[][];
    distance: number;
    ascent: number | null;
    descent: number | null;
    meanElevation: number | null;
    moving: number | null;
}

/** Only system files are replaceable. In particular a user-provided SVG is a real photo. */
export function hasDefaultArtwork(trail: Trail): boolean {
    const photos = trail.photos ?? [];
    return !photos.length || (photos.length === 1 &&
        /^wanderer_route_placeholder_(?:[a-zA-Z0-9]+\.svg|tb(?:v[23])?[0-9a-f]{16}_[a-zA-Z0-9]+\.png)$/.test(photos[0]));
}

export function useMapCover(trail: Trail, selected?: string): boolean {
    return !selected && trail.public === true && !!(trail.gpx || trail.polyline || trail.expand?.gpx_data) && hasDefaultArtwork(trail);
}

function movingTimer(extensions: unknown): number | undefined {
    if (!extensions || typeof extensions !== "object") return;
    for (const [key, entry] of Object.entries(extensions)) {
        if (!/^(?:.*:)?(?:movingTimeSeconds|moving_time|movingTime)$/.test(key)) continue;
        const unit = String(entry?.$?.unit ?? "").trim() || "s";
        const value = parseGpxNumber(entry?._ ?? entry);
        if (/^(s|sec|seconds)$/i.test(unit) && value != null && value >= 0 && value <= 31_536_000) return value;
    }
}

/** Measure the original segments before simplifying them for a card. Never count gaps or elapsed time as motion. */
export function readCoverTrack(xml: string, budget: number): CoverTrack | null {
    const source = parseGpxXml(xml)?.gpx;
    if (!source) return null;
    const gpx = new GPX(source);
    gpx.convertRoutesToTracks();
    const tracks = (gpx.trk ?? []).filter(t => t.trkseg?.some(s => s.trkpt?.length));
    const segments = tracks.flatMap(t => t.trkseg ?? []).map(s => s.trkpt ?? []).filter(s => s.length >= 2);
    if (!segments.length || segments.length * 2 > budget) return null;
    const count = segments.reduce((sum, line) => sum + line.length, 0);
    const fraction = count <= budget ? 1 : (budget - 2 * segments.length) / (count - 2 * segments.length);
    const timers = tracks.map(t => movingTimer(t.extensions));
    const timer = movingTimer(gpx.metadata?.extensions) ?? movingTimer(gpx.extensions) ??
        (timers.length && timers.every(v => v !== undefined) ? timers.reduce((a, b) => a + b, 0) : undefined);
    const lines: Sample[][] = [];
    let distance = 0, ascent = 0, descent = 0, motion = 0, timed = true;
    let heightCount = 0, heightSum = 0;
    let lastLon: number | undefined;
    for (const segment of segments) {
        // Reset the elevation filter at a recording gap, just as we reset distance and time.
        const metrics = new GpxMetricsComputation(5, 5);
        const line: Sample[] = [];
        const last = segment.length - 1;
        const steps = 1 + Math.floor((last - 1) * fraction);
        let previous: Sample | undefined;
        for (const [i, p] of segment.entries()) {
            const lat = p.$.lat;
            let lon = p.$.lon;
            if (lat == null || lon == null || Math.abs(lat) > 85.051129 || Math.abs(lon) > 180) return null;
            if (lastLon !== undefined) lon += 360 * Math.round((lastLon - lon) / 360);
            lastLon = lon;
            const elevation = parseGpxNumber(p.ele) ?? null;
            if (elevation != null) { heightCount++; heightSum += elevation; }
            const previousDistance = metrics.totalDistance;
            metrics.addAndFilter(p);
            if (previous) {
                const meters = metrics.totalDistance - previousDistance;
                const start = segment[i - 1].time, end = p.time;
                if (!start || !end || end < start) timed = false;
                else {
                    const seconds = (end.getTime() - start.getTime()) / 1000;
                    const rise = elevation != null && previous[2] != null ? elevation - previous[2] : 0;
                    // Same 1 km/h 3D stop threshold as gpxgo.MovingData().
                    if (Math.hypot(meters, rise) * 3.6 > seconds) motion += seconds;
                }
            }
            previous = [lon, lat, elevation, distance + metrics.totalDistance];
            if (i === Math.round(line.length * last / steps)) line.push(previous);
        }
        distance += metrics.totalDistance;
        ascent += metrics.finalElevationGain;
        descent += metrics.finalElevationLoss;
        lines.push(line);
    }
    if (!(distance > 0)) return null;
    return {
        lines, distance,
        ascent: heightCount === count ? ascent : null,
        descent: heightCount === count ? descent : null,
        meanElevation: heightCount ? heightSum / heightCount : null,
        moving: timer ?? (timed && motion > 0 ? motion : null),
    };
}

/** Immediate route outline for the grid, also usable offline if the full track is unavailable. */
export function outline(trail: CoverTrail): CoverTrack | null {
    if (!trail.polyline) return null;
    const points = decodePolyline(trail.polyline, 5);
    if (points.length < 2 || points.some(([x, y]) => Math.abs(x) > 180 || Math.abs(y) > 85.051129)) return null;
    const line: Sample[] = [];
    for (const [x, y] of points) {
        const lon = x + 360 * Math.round(((line.at(-1)?.[0] ?? x) - x) / 360);
        line.push([lon, y, null, 0]);
    }
    return { lines: [line], distance: 0, ascent: null, descent: null, meanElevation: null, moving: null };
}

export function coverMetrics(trail: CoverTrail, track: CoverTrack | null) {
    const km = (trail.distance || track?.distance || 0) / 1000;
    const ascent = trail.elevation_gain || track?.ascent;
    const seconds = trail.moving_duration || track?.moving;
    const pace = km && seconds ? Math.round(seconds / km) : null;
    const pad = (n: number) => String(Math.floor(n)).padStart(2, "0");
    const moving = seconds != null ? Math.round(seconds) : null;
    const rating = trail.difficulty && { easy: 1, moderate: 3, difficult: 5 }[trail.difficulty];
    // TraceBloom's effort tiers; use full-track height data, not the card's sampled profile.
    const gain = (ascent ?? 0) / 1000;
    const loss = (trail.elevation_loss || (track?.descent ?? ascent ?? 0)) / 1000;
    const altitudeFactor = 1 + Math.max(0, track?.meanElevation ?? 0) / 5500;
    const score = Number(((km / 10 + gain + loss) * (4 + km / 20 + gain / 2) / 10 * altitudeFactor).toFixed(2));
    const level = rating || (km > 0 && ascent != null ? 1 + [1.5, 3, 5, 8].filter(n => score > n).length : 0);
    return {
        level, authored: !!rating,
        distance: km ? km.toFixed(2) : "—",
        duration: moving != null ? `${Math.floor(moving / 3600)}:${pad(moving / 60 % 60)}:${pad(moving % 60)}` : "—",
        pace: pace != null ? `${Math.floor(pace / 60)}:${pad(pace % 60)}` : "—",
        ascent: ascent != null ? String(Math.round(ascent)) : "—",
    };
}
