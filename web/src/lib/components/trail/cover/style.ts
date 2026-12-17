import type { ExpressionSpecification, LineLayerSpecification, Map, StyleSpecification } from "maplibre-gl";
import type { coverGeometry } from "./geometry";

// TraceBloom's Alpine palette by day, the existing dark palette by night.
// Only paint depends on the theme: switching never replaces the map or its sources.
function tone(light: string | ExpressionSpecification, dark: string | ExpressionSpecification): ExpressionSpecification {
    return ["case", ["==", ["global-state", "theme"], "dark"], dark, light];
}

// Labels, profile and values live in HTML/SVG. No sprite, glyph or screenshot service.
export function coverBasemap(): StyleSpecification {
    return {
        version: 8,
        transition: { duration: 0 },
        sources: {
            base: { type: "vector", url: "https://tiles.openfreemap.org/planet" },
        },
        layers: [
            { id: "paper", type: "background", paint: { "background-color": tone("#f2f0ea", "#111417") } },
            { id: "land", source: "base", "source-layer": "landcover", type: "fill", paint: {
                "fill-color": tone(["match", ["get", "class"], "wood", "#e1e1d5", "farmland", "#eeebe4", "#e8e7dd"], "#171d1d"), "fill-opacity": .6 } },
            { id: "water", source: "base", "source-layer": "water", type: "fill", paint: { "fill-color": tone("#d3dde2", "#0e202e") } },
            { id: "streams", source: "base", "source-layer": "waterway", type: "line", paint: { "line-color": tone("#c3d1d9", "#224158"), "line-width": .9 } },
            { id: "buildings", source: "base", "source-layer": "building", type: "fill", paint: { "fill-color": tone("#dcd7ce", "#2b3036"), "fill-opacity": .75 } },
            { id: "roads", source: "base", "source-layer": "transportation", type: "line",
                paint: { "line-color": tone(
                    ["match", ["get", "class"], ["motorway", "trunk"], "#ada596", "primary", "#b8b0a2", "secondary", "#c1baad",
                        "tertiary", "#c9c3b7", "service", "#d9d4ca", ["path", "track"], "#e0dcd3", "#d2ccc1"],
                    ["match", ["get", "class"], ["motorway", "trunk", "primary"], "#49505a", "#2e353c"]),
                    "line-width": ["interpolate", ["linear"], ["zoom"], 8, .4, 13, 1.1, 17, 3] } },
        ],
    };
}

// A separate overlay keeps the orange line when the reader switches basemaps.
export function routeLayers(id: string): LineLayerSpecification[] {
    const layout = { "line-cap": "round", "line-join": "round" } as const;
    return [
        { id: `${id}-edge`, type: "line", source: id, layout,
            paint: { "line-color": tone("#fffdf8", "#0b0d10"), "line-width": 5, "line-opacity": .65 } },
        { id, type: "line", source: id, layout,
            paint: { "line-color": tone("#f45b1f", "#ff611e"), "line-width": 3 } },
    ];
}

export function fitRoute(map: Map, { bounds, insets }: ReturnType<typeof coverGeometry>) {
    const { clientWidth: w, clientHeight: h } = map.getContainer();
    if (!w || !h) return;
    map.fitBounds(bounds, { animate: false, maxZoom: 17, padding: {
        top: h * insets.top, bottom: h * insets.bottom, left: w * insets.left, right: w * insets.right,
    } });
}
