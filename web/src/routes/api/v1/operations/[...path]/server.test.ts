import PocketBase from "pocketbase";
import { beforeEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ permissions: vi.fn(), convert: vi.fn() }));
vi.mock("$app/env/private", () => ({ ORIGIN: "https://site.example" }));
vi.mock("#lib/server/operations.ts", () => ({ operationsHeaders: { "cache-control": "private, no-store", vary: "Cookie, Authorization" }, operationsPermissions: mocks.permissions }));
vi.mock("#lib/util/gpx_util.ts", () => ({ fromFile: mocks.convert }));
import { GET, POST, PUT, PATCH } from "./+server";
type ProxyEvent = Parameters<typeof POST>[0];
const origin = "https://site.example";
const token = `test.${Buffer.from(JSON.stringify({ exp: Math.floor(Date.now() / 1000) + 3600 })).toString("base64url")}.test`;
const doc = { summary: "", coverAssetId: "", blocks: [] };
function event(path = "drafts", options: { method?: string; authenticated?: boolean; origin?: string; body?: BodyInit; type?: string } = {}) {
    const pb = new PocketBase("https://database.example");
    const user = { id: "user00000000001", collectionName: "users", collectionId: "users" };
    if (options.authenticated !== false) pb.authStore.save(token, user);
    const url = new URL(`/api/v1/operations/${path}`, origin);
    const headers = new Headers({ origin: options.origin ?? origin });
    if (options.type) headers.set("content-type", options.type);
    const f = vi.fn<typeof fetch>().mockResolvedValue(new Response(JSON.stringify({ id: "created" }), { headers: { "content-type": "application/json" } }));
    return { params: { path }, url, request: new Request(url, { method: options.method ?? "POST", headers, body: options.body }), locals: { pb, user: options.authenticated === false ? null : user }, fetch: f } as unknown as ProxyEvent;
}
beforeEach(() => { mocks.permissions.mockReset().mockResolvedValue({ canOperate: true, canReview: false }); mocks.convert.mockReset(); });
describe("operations HTTP proxy", () => {
    it("rejects anonymous and cross-origin writes before reading or forwarding payloads", async () => {
        const anonymous = event("drafts", { authenticated: false });
        expect((await POST(anonymous)).status).toBe(401);
        const crossed = event("drafts", { origin: "https://another.example", body: "{}", type: "application/json" });
        expect((await POST(crossed)).status).toBe(403);
        expect(anonymous.fetch).not.toHaveBeenCalled(); expect(crossed.fetch).not.toHaveBeenCalled();
        expect(mocks.permissions).not.toHaveBeenCalled();
    });
    it("checks the configured public origin behind the adapter's internal host", async () => {
        const e = event("drafts", { body: "{}", type: "application/json" });
        e.url.host = "web.internal";
        expect((await POST(e)).status).toBe(200);
        const crossed = event("drafts", { origin: "https://web.internal", body: "{}", type: "application/json" });
        crossed.url.host = "web.internal";
        expect((await POST(crossed)).status).toBe(403);
        expect(crossed.fetch).not.toHaveBeenCalled();
    });
    it("does not accept a client profile role as reviewer authorization", async () => {
        const e = event("reviews/review000000001/decision", { body: JSON.stringify({ revision: 1, decision: "approve" }), type: "application/json" });
        expect((await POST(e)).status).toBe(403);
        expect(e.fetch).not.toHaveBeenCalled();
    });
    it("forwards only validated creation fields using the current user credential", async () => {
        const e = event("drafts", { body: JSON.stringify({ name: "Route", public: true, owner: "another-user" }), type: "application/json" });
        expect((await POST(e)).status).toBe(200);
        const [target, init] = vi.mocked(e.fetch).mock.calls[0];
        expect(String(target)).toBe("https://database.example/operations/drafts");
        expect(JSON.parse(String(init?.body))).toEqual({ name: "Route" });
        expect(new Headers(init?.headers).get("authorization")).toBe(token);
    });
    it("rejects unknown paths and malformed draft documents without any database write", async () => {
        const unknown = event("../api/collections/users");
        expect((await POST(unknown)).status).toBe(404);
        const invalid = event("drafts/draft0000000001", { method: "PUT", body: JSON.stringify({ revision: 1, name: "Route", document: { ...doc, blocks: [{ type: "script" }] } }), type: "application/json" });
        expect((await PUT(invalid)).status).toBe(400);
        expect(invalid.fetch).not.toHaveBeenCalled();
    });
    it("applies backend metadata limits before forwarding a mutation", async () => {
        const metadata = event("drafts/draft0000000001/assets/asset0000000001", { method: "PATCH", body: JSON.stringify({ revision: 1, category: "photo", title: "", caption: "", waypoint: "x".repeat(81) }), type: "application/json" });
        expect((await PATCH(metadata)).status).toBe(400);
        expect(metadata.fetch).not.toHaveBeenCalled();
        mocks.permissions.mockResolvedValue({ canOperate: false, canReview: true });
        const decision = event("reviews/review000000001/decision", { body: JSON.stringify({ revision: 1, decision: "return", reason: "x".repeat(4001) }), type: "application/json" });
        expect((await POST(decision)).status).toBe(400);
        expect(decision.fetch).not.toHaveBeenCalled();
    });

    it("preserves a revision conflict and returns no raw backend diagnostic", async () => {
        const e = event("drafts", { body: "{}", type: "application/json" });
        vi.mocked(e.fetch).mockResolvedValue(new Response(JSON.stringify({ message: "operations_revision_conflict", secret: "not-for-client" }), { status: 409 }));
        const r = await POST(e); expect(r.status).toBe(409);
        expect(await r.json()).toEqual({ message: "operations_revision_conflict" });
    });
    it("streams public authorized image bytes and retains protective headers without cookies", async () => {
        const e = event("assets/asset0000000001/route.svg", { method: "GET", authenticated: false });
        vi.mocked(e.fetch).mockResolvedValue(new Response("<svg/>", { headers: { "content-type": "image/svg+xml", "content-security-policy": "sandbox; default-src 'none'", "set-cookie": "should-not-forward" } }));
        const r = await GET(e); expect(r.status).toBe(200); expect(await r.text()).toBe("<svg/>");
        expect(r.headers.get("content-security-policy")).toContain("sandbox");
        expect(r.headers.get("set-cookie")).toBeNull(); expect(r.headers.get("cache-control")).toBe("private, no-store");
    });
});
