import { describe, expect, it, vi } from "vitest";
import { ClientResponseError } from "pocketbase";
import { load } from "./+page.server";

const drafts = "/operations/drafts";
const reviews = "/operations/reviews?status=pending";
const featured = "/homepage/admin/featured";
const draft = {
    id: "trail-draft", name: "Ridge", updated: "2026-12-15", created: "2026-12-01", status: "draft", revision: 4,
    document: { summary: "private", coverAssetId: "", blocks: [] }, track: null, assets: [], reason: "", trailId: "",
};
const submission = {
    id: "submission", draftId: draft.id, status: "pending", ownerName: "Author", snapshot: draft,
    revision: 4, created: "2026-12-15", reviewedAt: "", reason: "", trailId: "",
};

function fixture(grants: string[] = []) {
    const send = vi.fn(async (path: string) => {
        if (path === featured) return { revision: 3, items: [{ id: "123456789abcdef" }] };
        const items = path === drafts ? Array(7).fill(draft) : [submission];
        return { page: 1, perPage: 20, totalPages: 1, totalItems: items.length, items };
    });
    const authStore = { isValid: true, record: { id: "user" } };
    const layout = {
        operationsPermissions: { userId: "user", canOperate: grants.includes(drafts), canReview: grants.includes(reviews) },
        homepageEditorUserID: grants.includes(featured) ? "user" : null,
        operationsPermissionError: false,
    };
    const event = {
        locals: { user: { id: "user" } as { id: string } | null, pb: { authStore, send } },
        parent: async () => layout,
        setHeaders: vi.fn(),
    };
    return { event, authStore, layout, send, run: () => load(event as unknown as Parameters<typeof load>[0]) };
}

describe("workspace overview", () => {
    it("redirects anonymous or mismatched sessions before reading any content", async () => {
        const f = fixture([drafts, reviews, featured]);
        f.authStore.record.id = "someone-else";
        await expect(f.run()).rejects.toMatchObject({ status: 303, location: "/login?r=/admin" });
        f.event.locals.user = null;
        await expect(f.run()).rejects.toMatchObject({ status: 303 });
        expect(f.send).not.toHaveBeenCalled();
    });

    it("denies ordinary users and stale grants, distinguishes a permission outage", async () => {
        const f = fixture();
        await expect(f.run()).rejects.toMatchObject({ status: 403 });
        f.layout.operationsPermissions = { userId: "other", canOperate: true, canReview: true };
        f.layout.homepageEditorUserID = "other";
        await expect(f.run()).rejects.toMatchObject({ status: 403 });
        f.layout.operationsPermissionError = true;
        await expect(f.run()).rejects.toMatchObject({ status: 503 });
        expect(f.send).not.toHaveBeenCalled();
    });

    it.each([drafts, reviews, featured])("only requests the granted collection: %s", async grant => {
        const f = fixture([grant]);
        await expect(f.run()).resolves.toMatchObject({
            recent: grant === drafts ? { count: 7 } : null,
            pending: grant === reviews ? { count: 1 } : null,
            featuredCount: grant === featured ? 1 : null,
        });
        expect(f.send.mock.calls.map(([path]) => path)).toEqual([grant]);
        expect(f.event.setHeaders).toHaveBeenCalledWith({ "cache-control": "private, no-store", vary: "Cookie, Authorization" });
    });

    it("limits recently updated rows and never sends private document bodies or snapshots to the dashboard", async () => {
        const result = await fixture([drafts, reviews, featured]).run();
        expect(result).toEqual({
            recent: { count: 7, items: Array(6).fill({ id: draft.id, name: draft.name, updated: draft.updated, status: draft.status }) },
            pending: { count: 1, items: [{ id: submission.id, ownerName: submission.ownerName, name: draft.name }] },
            featuredCount: 1,
        });
    });

    it("does not turn a revoked grant into a service error or expose a transport failure", async () => {
        const f = fixture([reviews]);
        f.send.mockRejectedValueOnce(new ClientResponseError({ status: 403 }));
        await expect(f.run()).rejects.toMatchObject({ status: 403 });
        f.send.mockRejectedValueOnce(new Error("private upstream details"));
        await expect(f.run()).rejects.toMatchObject({ status: 503, body: { message: "operations_unavailable" } });
    });
});
