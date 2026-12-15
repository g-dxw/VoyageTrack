import { describe, expect, it } from "vitest";
import { assetsForBlock, publicationAssetURL, sectionTitle } from "./article_view";
import type { Asset, ContentBlock } from "#lib/models/operations.ts";
const first: Asset = { id: "abcdefghijklmno", draftId: "draft", filename: "first.svg", category: "diagram", title: "First", caption: "", url: "/api/v1/operations/assets/abcdefghijklmno/first.svg" };
const second: Asset = { ...first, id: "pqrstuvwxyz1234", filename: "second.png", url: "/api/v1/operations/assets/pqrstuvwxyz1234/second.png" };
describe("published article media boundaries", () => {
    it("accepts only permission checked same-site asset URLs", () => {
        expect(publicationAssetURL(first)).toBe(first.url);
        for (const url of ["javascript:alert(1)", "data:image/svg+xml,<svg/>", "https://tracker.test/a.png", "//tracker.test/a.png", "/api/files/private/a.png", first.url + "?token=secret", first.url + "/../x"]) expect(publicationAssetURL({ url })).toBe("");
    });
    it("preserves article asset order and excludes missing or foreign references", () => {
        const block: ContentBlock = { id: "gallery", type: "media", title: "Photos", assetIds: [second.id, "missing", first.id] };
        expect(assetsForBlock(block, [first, second]).map(asset => asset.id)).toEqual([second.id, first.id]);
        expect(assetsForBlock({ ...block, assetIds: ["external"] }, [{ ...first, id: "external", url: "https://tracker.test/a.svg" }])).toEqual([]);
    });
    it("uses plain chapter titles with point names as fallback", () => {
        expect(sectionTitle({ id: "p", type: "waypoint", title: "", point: { name: "鸿门岩", description: "Start" } })).toBe("鸿门岩");
        expect(sectionTitle({ id: "p", type: "text", title: "  Introduction  " })).toBe("Introduction");
    });
});
