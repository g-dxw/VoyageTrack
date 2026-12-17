import { waypointRows } from "#lib/components/operations/route_geometry.ts";
import { assetsForBlock, publicationAssetURL } from "#lib/components/publishing/article_view.ts";
import type { ContentBlock, Publication } from "#lib/models/operations.ts";
import type { Waypoint } from "#lib/models/waypoint.ts";
import { getFileURL, isVideoURL } from "#lib/util/file_util.ts";
import { formatHTMLAsText } from "#lib/util/format_util.ts";
import { waypointPhotoLink } from "#lib/util/sanitize_html.ts";
import type { CoverTrack } from "../cover/track";

/** Match the editor's walking order and pin numbers without modifying published chapters. */
export function detailStops(publication: Publication | null, legacy: Waypoint[], track: CoverTrack | null) {
    const blocks: ContentBlock[] = publication?.document.blocks ?? legacy.map((p, index) => ({
        type: "waypoint", id: String(index), title: p.name || "",
        point: { name: p.name || "", description: p.description || "", lat: p.lat, lon: p.lon,
            distance: p.distance_from_start || undefined },
    }));
    if (!blocks.some(block => block.type === "waypoint" && block.point)) return [];
    // An outline is only a drawing, not a source of inferred distances or elevation.
    const lines = track?.distance ? track.lines : [];
    const rows = waypointRows(blocks, {
        lines: lines.map(line => line.map(([lon, lat]) => ({ $: { lon, lat } }))),
        heights: lines.map(line => line.map(p => p[2] ?? undefined)),
        cumulative: lines.map(line => line.map(p => p[3])),
    });
    return rows.map(({ block, number, distance, elevation }) => {
        const original = publication ? null : legacy[Number(block.id)];
        const images = publication ? assetsForBlock(block, publication.assets).map(asset => ({
            src: publicationAssetURL(asset), title: asset.title, caption: asset.caption,
        })) : (original?.photos ?? []).filter(file => !isVideoURL(file)).map(file => ({
            src: getFileURL(original!, file), title: "", caption: "",
        }));
        const description = block.point.description;
        const photoLink = waypointPhotoLink(description.trim());
        return {
            id: block.id, number, distance, elevation, point: block.point, title: block.title,
            name: block.point.name.trim() || block.title.trim(), images, photoLink,
            text: photoLink ? "" : formatHTMLAsText(description),
        };
    });
}

export type DetailStop = ReturnType<typeof detailStops>[number];
