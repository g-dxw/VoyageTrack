import type { CoverTrack, Sample } from "./track";

/** Distances belong to the original track, not the length of the display polyline. */
export function elevationProfile(lines: Sample[][], publishedDistance?: number) {
    const samples: Sample[] = [];
    let low = Infinity, high = -Infinity;
    const distance = lines.at(-1)?.at(-1)?.[3] ?? 0;
    if (!distance) return null;
    for (const line of lines) {
        for (const p of line) {
            if (p[2] == null) continue;
            low = Math.min(low, p[2]);
            high = Math.max(high, p[2]);
            samples.push(p);
        }
    }
    if (samples.length < 2) return null;
    // Keep the cursor and the printed total on the same distance scale. The published
    // recording may use a different geodesic calculation than the browser.
    const metersAt = (p: Sample) => (p[3] / distance) * (publishedDistance || distance);
    const x = (p: Sample) => Math.round(1000 * p[3] / distance);
    const y = (p: Sample) => high === low ? 50 : Math.round(92 - 86 * (p[2]! - low) / (high - low));
    let stroke = "", fill = "";
    for (const line of lines) {
        let start = -1, last = 0;
        for (let i = 0; i <= line.length; i++) {
            const p = line[i];
            if (p?.[2] == null) {
                if (start !== -1) fill += `L${last} 100H${start}Z`;
                start = -1;
                continue;
            }
            last = x(p);
            const step = `${start === -1 ? "M" : "L"}${last} ${y(p)}`;
            if (start === -1) start = last;
            stroke += step;
            fill += step;
        }
    }
    function nearest(ratio: number) {
        const m = ratio * distance;
        let a = 0, b = samples.length - 1;
        while (a < b) {
            const mid = Math.floor((a + b) / 2);
            if (samples[mid][3] < m) a = mid + 1;
            else b = mid;
        }
        return samples[a > 0 && m - samples[a - 1][3] < samples[a][3] - m ? a - 1 : a];
    }
    return { low, high, stroke, fill, x, y, nearest, metersAt };
}

/** The SVG first paint uses the same Mercator viewport and safe area as the interactive map. */
const mercatorY = (lat: number) => Math.asinh(Math.tan(lat * Math.PI / 180)) * 180 / Math.PI;

export function coverGeometry(track: CoverTrack, interactive = false, width = 300, height = 400) {
    // Keep pins clear of the viewer's right-hand controls and bottom toolbar even on a phone.
    const insets = interactive
        ? {
            top: Math.min(.2, Math.max(.105, 36 / height)),
            bottom: Math.min(.25, Math.max(.105, 66 / height)),
            left: .085, right: Math.min(.25, Math.max(.085, 74 / width)),
        }
        : { top: .227, bottom: .318, left: .085, right: .085 };
    let west = Infinity, south = Infinity, east = -Infinity, north = -Infinity;
    const coordinates = track.lines.map(line => line.map(([lon, lat]) => {
        west = Math.min(west, lon);
        east = Math.max(east, lon);
        south = Math.min(south, lat);
        north = Math.max(north, lat);
        return [lon, lat];
    }));
    const bounds: [number, number, number, number] = [west, south, east, north];
    const top = mercatorY(north), bottom = mercatorY(south);
    const scale = Math.min(width * (1 - insets.left - insets.right) / Math.max(east - west, 1e-8),
        height * (1 - insets.top - insets.bottom) / Math.max(top - bottom, 1e-8), 512 * 2 ** 17 / 360);
    const project = (lon: number, lat: number) => ({
        x: width / 2 * (1 + insets.left - insets.right) + (lon - (east + west) / 2) * scale,
        y: height / 2 * (1 + insets.top - insets.bottom) + ((top + bottom) / 2 - mercatorY(lat)) * scale,
    });
    const path = coordinates.map(line => line.map(([x, y], i) => {
        const { x: px, y: py } = project(x, y);
        return `${i ? "L" : "M"}${px.toFixed(2)} ${py.toFixed(2)}`;
    }).join("")).join("");
    const zoom = Math.log2(scale * 360 / 512);
    return { bounds, insets, path, width, height, zoom, project, route: { type: "MultiLineString" as const, coordinates } };
}
