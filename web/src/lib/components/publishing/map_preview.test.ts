import {describe,expect,it} from "vitest";
import GPX from "#lib/models/gpx/gpx.ts";
import {articlePoints, mapPreviewTrail, mapPreviewWaypoints} from "./map_preview";
describe("submitted GPX map preview",() => {
    it("connects real GPX geometry to the existing map's Trail.expand.gpx path",() => {
        const gpx=GPX.parse('<gpx version="1.1"><wpt lat="30" lon="100"><name>Camp</name></wpt><trk><trkseg><trkpt lat="30" lon="100"><ele>1000</ele></trkpt><trkpt lat="30.01" lon="100.01"><ele>1100</ele></trkpt></trkseg></trk></gpx>');
        const trail=mapPreviewTrail(gpx);
        expect(trail.expand?.gpx).toBe(gpx);
        expect(trail.expand?.gpx?.toGeoJSON().features).toHaveLength(1);
        expect(mapPreviewWaypoints(gpx)).toMatchObject([{name:"Camp",lat:30,lon:100}]);
    });

    it("uses the article's edited coordinates and retains text-only stops in the sidebar", () => {
        const { points, waypoints } = articlePoints({ summary: "", coverAssetId: "", blocks: [
            { id: "intro", type: "text", title: "Overview" },
            { id: "camp", type: "waypoint", title: "", point: { name: "Camp", description: "Moved", lat: 0, lon: -2, distance: 500 } },
            { id: "stop", type: "waypoint", title: "", point: { name: "Next stop", description: "", lat: 35 } },
        ] });
        expect(points.map(point => point.name)).toEqual(["Camp", "Next stop"]);
        expect(waypoints).toMatchObject([{ name: "Camp", description: "Moved", lat: 0, lon: -2, distance_from_start: 500 }]);
    });
});
