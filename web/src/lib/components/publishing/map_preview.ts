import type { ArticleDocument, Point } from "#lib/models/operations.ts";
import type { Waypoint } from "#lib/models/waypoint.ts";
import { parseGpxNumber } from "#lib/models/gpx/number.ts";
import type GPX from "#lib/models/gpx/gpx.ts";
import { Trail } from "#lib/models/trail.ts";

/** The existing map renders Trail.expand.gpx, not its legacy unused gpx prop. */
export function mapPreviewTrail(gpx: GPX): Trail {
    const trail = new Trail("",{id:"snapshot-preview",public:false});
    trail.expand = {gpx};
    return trail;
}
// Hand-drawn GPX has no altitude samples. Do not render a fictitious sea-level profile.
export function hasElevation(gpx: GPX) {
    return !!gpx.trk?.some(track => track.trkseg?.some(segment => segment.trkpt?.some(point => parseGpxNumber(point.ele) != null)));
}
export function mapPreviewWaypoints(gpx: GPX) {
    return (gpx.wpt || []).flatMap((point,index) => {
        const lat = Number(point.$.lat), lon = Number(point.$.lon);
        return Number.isFinite(lat) && Number.isFinite(lon) ? [{id:`snapshot-point-${index}`,name:point.name || "",description:point.desc || "",lat,lon,photos:[],author:""}] : [];
    });
}

/** Article order includes text-only stops; map markers require both coordinates. */
export function articlePoints(document: ArticleDocument) {
    const points: Point[] = [];
    const waypoints: Waypoint[] = [];
    for (const block of document.blocks) {
        if (block.type !== "waypoint" || !block.point) continue;
        const point = block.point;
        points.push(point);
        if (point.hidden || point.lat === undefined || point.lon === undefined) continue;
        waypoints.push({
            id: `article-point-${block.id}`, name: point.name, description: point.description,
            lat: point.lat, lon: point.lon, distance_from_start: point.distance,
            ...(point.icon ? { icon: point.icon } : {}),
            photos: [], author: "",
        });
    }
    return { points, waypoints };
}
