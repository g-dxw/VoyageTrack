import GPX from "#lib/models/gpx/gpx.ts";
import { parseGpxNumber } from "#lib/models/gpx/number.ts";
import Track from "#lib/models/gpx/track.ts";
import TrackSegment from "#lib/models/gpx/track-segment.ts";
import Waypoint from "#lib/models/gpx/waypoint.ts";
import { haversineDistance } from "#lib/models/gpx/utils.ts";
import type { ContentBlock, Point } from "#lib/models/operations.ts";

export type Location = { lon: number; lat: number };
export type Vertex = { line: number; index: number };
export type Lines = Waypoint[][];
export type WaypointBlock = ContentBlock & { type: "waypoint"; point: Point };
export type WaypointRow = { block: WaypointBlock; distance?: number; elevation?: number; number: number };
export type RoutePosition = Location & Vertex & { distance: number; elevation?: number; offset: number };

export function located(point: Partial<Location>): point is Location {
    return point.lat != null && point.lon != null && Math.abs(point.lat) <= 90 && Math.abs(point.lon) <= 180;
}

export function trackLines(source: GPX): Lines {
    return (source.trk ?? []).flatMap((track) =>
        (track.trkseg ?? []).flatMap((segment) => (segment.trkpt?.length ? [segment.trkpt] : []))
    );
}

export function geometry(lines: Lines, source?: GPX | null) {
    // Keep segment gaps, point extensions and source metadata when editing a copy.
    const route = new GPX({ $: source?.$, metadata: source?.metadata, extensions: source?.extensions, wpt: source?.wpt });
    const track = new Track({ ...source?.trk?.[0], trkseg: [] });
    track.trkseg = lines.map((points) => {
        const segment = new TrackSegment({});
        segment.trkpt = points;
        return segment;
    });
    route.trk = [track];
    return route;
}

export function routeFile(route: GPX) {
    return new File([route.toString({ renderOpts: { pretty: false } })], "route.gpx", { type: "application/gpx+xml" });
}

export function metres(a: Location, b: Location) {
    return haversineDistance(a.lat, a.lon, b.lat, b.lon);
}

function wrap(lon: number) {
    return lon > 180 ? lon - 360 : lon < -180 ? lon + 360 : lon;
}

// Build once per geometry, never measuring the gap between two track segments.
export function measure(lines: Lines) {
    let length = 0;
    const cumulative = lines.map((points) =>
        points.map((point, i) => {
            if (i) length += metres(points[i - 1].$ as Location, point.$ as Location);
            return length;
        })
    );
    // Parsed GPX preserves XML tag text, including empty <ele/> values.
    const heights = lines.map((line) => line.map((point) => parseGpxNumber(point.ele)));
    return { lines, length, cumulative, heights };
}
export type MeasuredRoute = ReturnType<typeof measure>;
// A public map already has distances and heights; it need not reconstruct editable GPX records.
type ProjectableRoute = Pick<MeasuredRoute, "cumulative" | "heights"> & { lines: Pick<Waypoint, "$" | "time">[][] };

/** Project onto a real segment. On a retraced section, prefer the matching photo time or saved pass. */
export function nearest(route: ProjectableRoute, point: Location, hint?: { time?: Date; distance?: number }) {
    const scale = Math.cos((point.lat * Math.PI) / 180);
    const photoTime = hint?.time?.getTime();
    let best = Infinity;
    let result: RoutePosition | undefined;
    let bestHint = Infinity;
    let hinted: RoutePosition | undefined;
    for (const [line, points] of route.lines.entries()) {
        const distances = route.cumulative[line];
        const heights = route.heights[line];
        for (let index = 1; index < points.length; index++) {
            const a = points[index - 1],
                b = points[index];
            const start = a.$ as Location,
                end = b.$ as Location;
            const dl = wrap(end.lon - start.lon);
            const x = wrap(point.lon - start.lon) * scale,
                y = point.lat - start.lat;
            const dx = dl * scale,
                dy = end.lat - start.lat;
            const norm = dx * dx + dy * dy;
            if (!norm) continue;
            const t = Math.min(1, Math.max(0, (x * dx + y * dy) / norm));
            const squared = (x - t * dx) ** 2 + (y - t * dy) ** 2;
            if (squared >= best && !hint) continue;
            const distance = distances[index - 1] + t * (distances[index] - distances[index - 1]);
            const offset = Math.sqrt(squared) * 111195;
            const h1 = heights[index - 1],
                h2 = heights[index];
            const position = {
                line,
                index,
                distance,
                offset,
                lon: wrap(start.lon + t * dl),
                lat: start.lat + t * dy,
                elevation: t === 0 ? h1 : t === 1 ? h2 : h1 != null && h2 != null ? h1 + t * (h2 - h1) : undefined,
            };
            if (squared < best) {
                best = squared;
                result = position;
            }
            if (hint) {
                let score = Infinity;
                if (
                    photoTime != null &&
                    a.time &&
                    b.time &&
                    photoTime >= a.time.getTime() &&
                    photoTime <= b.time.getTime()
                ) {
                    score = Math.abs(photoTime - a.time.getTime() - t * (b.time.getTime() - a.time.getTime()));
                } else if (hint.distance != null && Math.abs(distance - hint.distance) < 2)
                    score = Math.abs(distance - hint.distance);
                if (score < bestHint) {
                    hinted = position;
                    bestHint = score;
                }
            }
        }
    }
    return result && hinted && hinted.offset <= result.offset + 25 ? hinted : result;
}

// Sorting is a view; never rearrange the writer's chapters, captions or photo references.
export function waypointRows(blocks: ContentBlock[], route: ProjectableRoute): WaypointRow[] {
    let number = 0;
    return blocks
        .filter((block): block is WaypointBlock => block.type === "waypoint" && !!block.point)
        .map((block) => {
            const point = block.point;
            const projection = located(point)
                ? nearest(route, point, point.distance != null ? point : undefined)
                : undefined;
            return {
                block,
                distance: point.distance ?? projection?.distance,
                elevation: projection && projection.offset < 30 ? projection.elevation : undefined,
            };
        })
        .sort((a, b) => (a.distance ?? Infinity) - (b.distance ?? Infinity))
        .map((row) => ({ ...row, number: !row.block.point.hidden && located(row.block.point) ? ++number : 0 }));
}

export function insertVertex(lines: Lines, location: Location, at?: Vertex): Lines {
    const line = at?.line ?? Math.max(0, lines.length - 1);
    const points = [...(lines[line] ?? [])];
    points.splice(at?.index ?? points.length, 0, new Waypoint({ $: location }));
    const next = [...lines];
    next[line] = points;
    return next;
}

export function updateVertex(lines: Lines, at: Vertex, location?: Location): Lines {
    const points = [...lines[at.line]];
    if (location) points[at.index] = new Waypoint({ ...points[at.index], $: location });
    else points.splice(at.index, 1);
    const next = [...lines];
    next[at.line] = points;
    return next.filter((line) => line.length);
}

export function reverseLines(lines: Lines): Lines {
    const first = lines[0]?.[0]?.time,
        last = lines.at(-1)?.at(-1)?.time;
    return [...lines].reverse().map((line) =>
        [...line].reverse().map((point) => {
            if (!point.time) return point;
            const time = first && last ? new Date(first.getTime() + (last.getTime() - point.time.getTime())) : undefined;
            return new Waypoint({ ...point, time });
        })
    );
}

export function cropRoute(route: MeasuredRoute, from: number, to: number): Lines {
    const result: Lines = [];
    for (const [i, points] of route.lines.entries()) {
        const d = route.cumulative[i];
        const kept: Waypoint[] = [];
        for (const [j, b] of points.entries()) {
            if (j)
                for (const boundary of [from, to]) {
                    if (boundary <= d[j - 1] || boundary >= d[j]) continue;
                    const a = points[j - 1];
                    const h1 = route.heights[i][j - 1],
                        h2 = route.heights[i][j];
                    const ratio = (boundary - d[j - 1]) / (d[j] - d[j - 1]);
                    const mix = (start: number, end: number) => start + (end - start) * ratio;
                    kept.push(
                        new Waypoint({
                            $: { lon: wrap(a.$.lon! + wrap(b.$.lon! - a.$.lon!) * ratio), lat: mix(a.$.lat!, b.$.lat!) },
                            ele: h1 != null && h2 != null ? mix(h1, h2) : undefined,
                            time: a.time && b.time ? new Date(mix(a.time.getTime(), b.time.getTime())) : undefined,
                        })
                    );
                }
            if (d[j] >= from && d[j] <= to) kept.push(b);
        }
        if (kept.length > 1) result.push(kept);
    }
    return result;
}
