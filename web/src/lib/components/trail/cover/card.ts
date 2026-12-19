import type { Draft, PersonalTrack } from "#lib/models/operations.ts";
import type { Trail } from "#lib/models/trail.ts";
import { publicationAssetURL } from "#lib/components/publishing/article_view.ts";
import { getFileURL, isVideoURL } from "#lib/util/file_util.ts";
import { hasDefaultArtwork, useMapCover, type CoverTrail } from "./track";

export type CardCover = { trail: CoverTrail } & (
    | { kind: "route"; privateProfile?: string }
    | { kind: "photo"; src: string }
);

export function trailCover(trail: Trail, { allowVideo = false } = {}): CardCover {
    // Old private/shared trails can draw their authorized search outline locally.
    if (useMapCover(trail) || (!trail.public && trail.polyline && hasDefaultArtwork(trail))) {
        return { kind: "route", trail };
    }
    const photos = trail.photos ?? [];
    const photo = [photos.at(trail.thumbnail ?? 0), ...photos].find(file => file && (allowVideo || !isVideoURL(file)));
    return { kind: "photo", trail, src: getFileURL(trail, photo, photo?.toLowerCase().endsWith(".svg") ? undefined : "600x0") };
}

export function uploadCover(item: PersonalTrack): CardCover {
    // The upload library represents the original, even after a separate copy is edited or published.
    return {
        kind: "route", trail: { ...item.track, name: item.name, public: false },
        privateProfile: `/api/v1/operations/personal-tracks/${encodeURIComponent(item.id)}/cover`,
    };
}

export function draftCover(draft: Draft, untitled: string): CardCover {
    const { coverAssetId, details, summary } = draft.document;
    const trail: CoverTrail = {
        ...draft.track, name: draft.name || untitled, public: false,
        location: details?.location, difficulty: details?.difficulty || undefined, description: summary,
    };
    if (coverAssetId || !draft.track) {
        return { kind: "photo", trail, src: publicationAssetURL(draft.assets.find(asset => asset.id === coverAssetId)) };
    }
    return {
        kind: "route", trail,
        privateProfile: `/api/v1/operations/drafts/${encodeURIComponent(draft.id)}/cover?revision=${draft.revision}`,
    };
}
