import { Map, type GeoJSONSource } from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import { get } from "svelte/store";
import { theme } from "#lib/stores/theme_store.ts";
import "#lib/util/maplibre_worker.ts";
import type { coverGeometry } from "./geometry";
import { coverBasemap, fitRoute, routeLayers } from "./style";
import { isLoadedMapTile } from "#lib/components/publishing/map_readiness.ts";

type Geometry = ReturnType<typeof coverGeometry>;
const empty: GeoJSON.FeatureCollection = { type: "FeatureCollection", features: [] };

export function mountCoverMap(container: HTMLElement, locale: Record<string, string>,
    onReady: () => void, onFailure: () => void) {
    const style = coverBasemap();
    style.sources.trail = { type: "geojson", data: empty, tolerance: 0.15 };
    style.layers.push(...routeLayers("trail"));
    const map = new Map({ container, style, globalState: { theme: get(theme) }, locale, interactive: false,
        attributionControl: false, fadeDuration: 0, maxZoom: 18, pixelRatio: Math.min(devicePixelRatio, 1.5) });
    let geometry: Geometry | undefined;
    let styled = false;
    const sync = () => {
        if (!styled || !geometry) return;
        map.getSource<GeoJSONSource>("trail")?.setData(geometry.route);
        fitRoute(map, geometry);
    };
    let unsubscribe: (() => void) | undefined;
    map.once("style.load", () => {
        styled = true;
        unsubscribe = theme.subscribe(value => map.setGlobalStateProperty("theme", value));
        sync();
    });
    // A GeoJSON load (or the first tile) can precede the rest of the basemap by seconds.
    // Keep the SVG in place until the first complete frame; don't toggle it while panning.
    let receivedTile = false, failed = false;
    map.on("sourcedata", e => {
        if (e.sourceId === "base" && isLoadedMapTile(e)) receivedTile = true;
    });
    function complete() {
        if (!failed && receivedTile && geometry && map.areTilesLoaded()) {
            map.off("idle", complete);
            onReady();
        }
    }
    function fail() { failed = true; onFailure(); }
    map.on("idle", complete);
    map.on("error", fail);
    map.on("webglcontextlost", fail);
    return {
        update(data: Geometry) {
            const changed = geometry?.width !== data.width || geometry?.height !== data.height;
            geometry = data;
            if (changed) map.resize();
            sync();
        },
        remove() { unsubscribe?.(); map.remove(); },
    };
}
