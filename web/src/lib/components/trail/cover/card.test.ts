import { describe, expect, it } from "vitest";
import type { Draft, PersonalTrack } from "#lib/models/operations.ts";
import type { Trail } from "#lib/models/trail.ts";
import { draftCover, trailCover, uploadCover } from "./card";
import { coverMetrics, useMapCover } from "./track";

const track = {
    filename: "walk.gpx", date: "2026-10-01", distance: 13000, elevation_gain: 350, elevation_loss: 300,
    duration: 3000, lat: 30, lon: 106,
};
const draft: Draft = {
    id: "draft0000000001", name: "Working copy", revision: 5, status: "published", track,
    document: { summary: "Summary", coverAssetId: "", blocks: [], details: {
        location: "Chongqing", difficulty: "moderate", category: "", subcategory: "", tags: [],
    } },
    assets: [], trailId: "trail0000000001", reason: "", created: "", updated: "",
};

describe("trail card sources", () => {
    it("keeps private uploads tied to their originals, not the public trail or the edited draft", () => {
        const upload: PersonalTrack = { id: "track0000000001", name: "Original", created: "", track, publication: draft };
        const cover = uploadCover(upload);
        expect(cover).toMatchObject({ kind: "route", privateProfile: "/api/v1/operations/personal-tracks/track0000000001/cover",
            trail: { name: "Original", public: false, date: track.date } });
        expect(coverMetrics(cover.trail, null)).toMatchObject({ distance: "13.00", duration: "—", pace: "—" });
    });

    it("uses the working revision, not a previously published file, and only requests an existing track", () => {
        expect(draftCover(draft, "Untitled")).toMatchObject({ kind: "route",
            privateProfile: "/api/v1/operations/drafts/draft0000000001/cover?revision=5",
            trail: { public: false, location: "Chongqing", difficulty: "moderate" } });
        expect(draftCover({ ...draft, name: "", track: null }, "Untitled")).toMatchObject({
            kind: "photo", src: "", trail: { name: "Untitled" },
        });
    });

    it("prefers a selected asset and never substitutes an external URL or the draft's route", () => {
        const url = "/api/v1/operations/assets/asset0000000001/cover.jpg";
        const selected: Draft = { ...draft, document: { ...draft.document, coverAssetId: "asset0000000001" },
            assets: [{ id: "asset0000000001", draftId: draft.id, category: "photo", filename: "cover.jpg", title: "", caption: "", url }] };
        expect(draftCover(selected, "")).toMatchObject({ kind: "photo", src: url });
        selected.assets[0].url = "https://external.invalid/cover.jpg";
        expect(draftCover(selected, "")).toMatchObject({ kind: "photo", src: "" });
    });

    it("can draw a private history outline without enabling the public map or overriding a user photo", () => {
        const trail: Trail = { id: draft.trailId, name: "Earlier trip", public: false, author: "A", completed: false,
            photos: ["wanderer_route_placeholder_123.svg"], tags: [], like_count: 0, gpx: "walk.gpx", polyline: "abc" };
        expect(useMapCover(trail)).toBe(false);
        expect(trailCover(trail)).toEqual({ kind: "route", trail });
        const custom = { ...trail, collectionId: "trails", photos: ["video.mp4", "my-route.svg"] };
        expect(trailCover(custom)).toMatchObject({ kind: "photo", src: `/api/v1/files/trails/${draft.trailId}/my-route.svg` });
    });
});
