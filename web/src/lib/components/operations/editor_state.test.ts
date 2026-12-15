import { describe, expect, it } from "vitest";
import type { ArticleDocument, Asset } from "#lib/models/operations.ts";
import { copyDocument, mediaBlock, moveBlock, referencedAssetIds, serializedEditor } from "./editor_state";

function article(): ArticleDocument {
    return {
        summary: "A day through three lakes", coverAssetId: "sandbox",
        blocks: [
            { id: "intro", type: "text", title: "Before you go", html: "<p>Keep the original description.</p>" },
            { id: "pass", type: "waypoint", title: "Pass", assetIds: ["sandbox", "pass-photo"], point: { name: "High pass", description: "Take care", lat: 30.2, lon: 102.6, distance: 8200 } },
            { id: "gallery", type: "media", title: "Lakes", assetIds: ["lake-photo", "sandbox"] },
        ],
    };
}

describe("operator article edit isolation", () => {
    it("keeps saved review content untouched while editing nested point and gallery values", () => {
        const saved = article();
        const before = serializedEditor("Three lakes", saved);
        const edit = copyDocument(saved);
        edit.blocks[1].point!.name = "New name";
        edit.blocks[1].assetIds!.push("new-photo");
        edit.summary = "Revised summary";
        expect(serializedEditor("Three lakes", saved)).toBe(before);
        expect(serializedEditor("Three lakes", edit)).not.toBe(before);
    });

    it("treats cover and every ordered block as references before permitting media deletion", () => {
        expect([...referencedAssetIds(article())].sort()).toEqual(["lake-photo", "pass-photo", "sandbox"]);

    });

    it("moves a waypoint with its descriptions and media without changing the saved ordering", () => {
        const saved = article();
        const ordered = moveBlock(saved, "pass", -1);
        expect(ordered.blocks.map(block => block.id)).toEqual(["pass", "intro", "gallery"]);
        expect(ordered.blocks[0]).toEqual(saved.blocks[1]);
        expect(saved.blocks.map(block => block.id)).toEqual(["intro", "pass", "gallery"]);
        expect(moveBlock(ordered, "pass", -1)).toEqual(ordered);
        expect(moveBlock(ordered, "missing", 1)).toEqual(ordered);
    });

    it("inserts only stable asset IDs and preserves selection order without storing raw URLs", () => {
        const selected = [
            { id: "photo-b", url: "/protected/b", caption: "B" },
            { id: "photo-a", url: "/protected/a", caption: "A" },
            { id: "photo-b", url: "/protected/b", caption: "B" },
        ] as Asset[];
        const block = mediaBlock("new-gallery", selected, "Views");
        expect(block).toEqual({ id: "new-gallery", type: "media", title: "Views", assetIds: ["photo-b", "photo-a"] });
        expect(JSON.stringify(block)).not.toContain("/protected/");
    });
});
