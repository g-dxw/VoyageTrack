import { describe, expect, it, vi } from "vitest";
import { createDraft, operationsErrorKey, OperationsAPIError, readPublishedArticle, saveDraft, submitDraft, uploadAsset } from "./operations_api";
import { ArticleDocumentSchema, DraftSchema, SaveDraftSchema } from "#lib/models/operations.ts";

const document = { summary: "A real route summary", coverAssetId: "", blocks: [{ id: "intro", type: "text" as const, title: "Overview", html: "<p>Route text</p>" }] };
const draft = { id: "draft0000000001", name: "Route", revision: 2, status: "draft", document, track: null, assets: [], trailId: "", reason: "", created: "2026-11-04", updated: "2026-11-04" };
const response = (value: unknown, status = 200) => new Response(JSON.stringify(value), { status, headers: { "content-type": "application/json" } });

describe("operations browser API boundaries", () => {
    it("persists ordered document and expected revision in a draft update", async () => {
        const f = vi.fn<typeof fetch>().mockResolvedValue(response(draft));
        const result = await saveDraft(draft.id, { revision: 1, name: "Route", document }, f);
        expect(result.revision).toBe(2);
        expect(f.mock.calls[0][0]).toBe(`/api/v1/operations/drafts/${draft.id}`);
        expect(JSON.parse(String(f.mock.calls[0][1]?.body))).toEqual({ revision: 1, name: "Route", document });
        expect(f.mock.calls[0][1]?.method).toBe("PUT");
    });
    it("does not turn an unavailable or malformed published article into legacy content", async () => {
        await expect(readPublishedArticle("trail0000000001", vi.fn<typeof fetch>().mockResolvedValue(response({ message: "operations_unavailable" }, 503)))).rejects.toMatchObject({ status: 503 });
        await expect(readPublishedArticle("trail0000000001", vi.fn<typeof fetch>().mockResolvedValue(response({ name: "incomplete" })))).rejects.toMatchObject({ status: 503 });
    });
    it("falls back only when no approved article exists", async () => {
        expect(await readPublishedArticle("trail0000000001", vi.fn<typeof fetch>().mockResolvedValue(response({ message: "operations_not_found" }, 404)))).toBeNull();
    });
    it("reports conflicts without automatically re-sending a mutation", async () => {
        const f = vi.fn<typeof fetch>().mockResolvedValue(response({ message: "operations_revision_conflict" }, 409));
        await expect(submitDraft(draft.id, 1, f)).rejects.toMatchObject({ status: 409, code: "operations_revision_conflict" });
        expect(f).toHaveBeenCalledTimes(1);
    });
    it("does not suggest discarding local work when a photo is in use or frozen in a review", () => {
        expect(operationsErrorKey(new OperationsAPIError(409, "operations_asset_in_use"))).toBe("operations-media-in-use");
        expect(operationsErrorKey(new OperationsAPIError(409, "operations_asset_locked"))).toBe("operations-media-locked");
        expect(operationsErrorKey(new OperationsAPIError(409, "operations_revision_conflict"))).toBe("operations-error-conflict");
    });
    it("uploads a categorized file independently from article HTML", async () => {
        const f = vi.fn<typeof fetch>().mockResolvedValue(response(draft));
        const file = new File(["<svg xmlns='http://www.w3.org/2000/svg'/>"] , "route.svg", { type: "image/svg+xml" });
        await uploadAsset(draft.id, 2, file, "diagram", "Route diagram", "Schematic", f);
        const form = f.mock.calls[0][1]?.body;
        expect(form).toBeInstanceOf(FormData);
        expect((form as FormData).get("category")).toBe("diagram");
        expect((form as FormData).get("revision")).toBe("2");
        expect(((form as FormData).get("file") as File).name).toBe("route.svg");
        expect(f.mock.calls[0][1]?.headers).toBeUndefined();
    });
    it("never displays arbitrary server diagnostic messages", async () => {
        const f = vi.fn<typeof fetch>().mockResolvedValue(response({ message: "private internal diagnostic" }, 500));
        try { await createDraft({}, f); throw new Error("expected rejection"); }
        catch (cause) { expect(cause).toBeInstanceOf(OperationsAPIError); expect((cause as OperationsAPIError).code).toBe("operations_unavailable"); }
        expect(operationsErrorKey(new Error("private diagnostic"))).toBe("operations-error-generic");
        expect(operationsErrorKey(new OperationsAPIError(409, "operations_pending"))).toBe("operations-error-conflict");
    });
    it("matches the server block ID alphabet and eighty-character boundary", () => {
        const block = document.blocks[0];
        const parse = (id: string) => ArticleDocumentSchema.safeParse({ ...document, blocks: [{ ...block, id }] }).success;
        expect(parse("A_" + "b".repeat(77) + "-")).toBe(true);
        expect(parse("a".repeat(81))).toBe(false);
        expect(parse("contains a space")).toBe(false);
    });
    it("keeps validation independent from saving incomplete drafts", () => {
        expect(ArticleDocumentSchema.safeParse({ summary: "", coverAssetId: "", blocks: [] }).success).toBe(true);
        expect(DraftSchema.safeParse(draft).success).toBe(true);
        expect(SaveDraftSchema.safeParse({ revision: Number.MAX_SAFE_INTEGER + 1, name: "Route", document }).success).toBe(false);
        expect(ArticleDocumentSchema.safeParse({ ...document, blocks: [{ id: "unsafe", type: "raw-svg", title: "" }] }).success).toBe(false);
        expect(ArticleDocumentSchema.safeParse({ ...document, blocks: [{ id: "point", type: "waypoint", title: "Point", point: { name: "Point", description: "", lat: 100 } }] }).success).toBe(false);
    });
});
