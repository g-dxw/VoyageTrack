import { describe, expect, it, vi } from "vitest";
import type { Publication, ContentBlock } from "#lib/models/operations.ts";
import type { Waypoint } from "#lib/models/waypoint.ts";
import type { CoverTrack } from "../cover/track";
import { detailStops } from "./stops";

vi.mock("$app/state", () => ({ page: { data: {} } }));

const track: CoverTrack = {
    lines: [[[0, 0, 10, 0], [.01, 0, 110, 1000]]],
    distance: 1000, ascent: 100, descent: 0, meanElevation: 60, moving: null,
};
const legacy: Waypoint[] = [{ lat: 0, lon: .007, name: "Legacy", photos: [], author: "walker" }];
const block = (id: string, lon?: number, hidden = false): ContentBlock => ({
    id, type: "waypoint", title: id, point: { name: id, description: "", lon, lat: 0, hidden },
});
const publication = (blocks: ContentBlock[]) => ({ document: { blocks }, assets: [] } as unknown as Publication);

describe("trail detail stop list and map", () => {
    it("uses walking order and the same continuous numbering as the editor, without changing the article", () => {
        const blocks = [block('late', .009), block('hidden', .003, true), block('text'), block('early', .002)];
        const rows = detailStops(publication(blocks), legacy, track);
        expect(rows.map(row => [row.name, row.number])).toEqual([['early', 1], ['hidden', 0], ['late', 2], ['text', 0]]);
        expect(rows[0].distance).toBeCloseTo(200);
        expect(rows[0].elevation).toBeCloseTo(30);
        expect(blocks.map(row => row.id)).toEqual(['late', 'hidden', 'text', 'early']);
    });

    it("keeps an explicitly empty publication empty and does not derive measurements from an outline", () => {
        expect(detailStops(publication([]), legacy, track)).toEqual([]);
        expect(detailStops(null, legacy, { ...track, distance: 0 })[0]).toMatchObject({
            number: 1, name: 'Legacy', distance: undefined, elevation: undefined,
        });
    });

    it("links exported photos without fetching them, and displays only permission-checked publication assets", () => {
        const exported = block('exported', .002), other = block('other', .006);
        exported.point!.description = 'https://down-files.2bulu.com/f/d1?downParams=abc%3D';
        other.point!.description = 'https://example.com/photo';
        other.assetIds = ['valid', 'external'];
        const article = publication([exported, other]);
        const src = '/api/v1/operations/assets/abcdefghijklmno/peak.jpg';
        article.assets = [{ id: 'valid', url: src }, { id: 'external', url: 'https://example.com/tracker' }] as Publication['assets'];
        const [photo, second] = detailStops(article, [], track);
        expect(photo).toMatchObject({ photoLink: exported.point!.description, text: '', images: [] });
        expect(second.photoLink).toBeUndefined();
        expect(second.images.map(image => image.src)).toEqual([src]);
    });
});
