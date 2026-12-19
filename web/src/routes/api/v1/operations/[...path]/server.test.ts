import PocketBase from "pocketbase";
import { beforeEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ permissions: vi.fn(), convert: vi.fn() }));
vi.mock("$app/env/private", () => ({ ORIGIN: "https://site.example" }));
vi.mock("#lib/server/operations.ts", () => ({ operationsHeaders: { "cache-control": "private, no-store", vary: "Cookie, Authorization" }, operationsPermissions: mocks.permissions }));
vi.mock("#lib/util/gpx_util.ts", () => ({ fromFile: mocks.convert, assertGpxWithinServerLimits: vi.fn(), FileTooLargeError: class extends Error {} }));
import { FileTooLargeError } from "#lib/util/gpx_util.ts";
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
describe("private cover profiles", () => {
    it.each(["personal-tracks", "drafts"])("samples only the authenticated %s track and drops file headers and metadata", async group => {
        const path = `${group}/track0000000001`;
        const e = event(`${path}/cover`, { method: "GET" });
        const xml = `<gpx><wpt lat="2" lon="3"><name>Secret</name></wpt><trk><trkseg>
            <trkpt lat="1" lon="1"><ele>10</ele></trkpt><trkpt lat="1" lon="2"><ele>80</ele></trkpt>
        </trkseg></trk></gpx>`;
        vi.mocked(e.fetch).mockResolvedValue(new Response(xml, { headers: { "content-disposition": "attachment; filename=secret.gpx" } }));
        const response = await GET(e);
        const [url, init] = vi.mocked(e.fetch).mock.calls[0];
        expect(String(url)).toBe(`https://database.example/operations/${path}/track`);
        expect(new Headers(init?.headers).get("authorization")).toBe(token);
        expect(response.status).toBe(200);
        expect(response.headers.get("cache-control")).toBe("private, no-store");
        expect(response.headers.get("vary")).toBe("Cookie, Authorization");
        expect(response.headers.has("content-disposition")).toBe(false);
        const profile = await response.json();
        expect(profile.lines[0]).toHaveLength(2);
        expect(JSON.stringify(profile)).not.toContain("Secret");
    });

    it("does not broaden access, accept writes or pass through bad GPX", async () => {
        const path = "drafts/draft0000000001/cover";
        for (const [e, status] of [
            [event(path, { method: "GET", authenticated: false }), 401],
            [event(path), 404], [event("personal-tracks/bad/cover", { method: "GET" }), 404],
        ] as const) {
            expect((await GET(e)).status).toBe(status);
            expect(e.fetch).not.toHaveBeenCalled();
        }
        for (const [source, expected] of [
            [new Response("denied", { status: 403 }), 403], [new Response("<gpx/>"), 422],
            [new Response("", { headers: { "content-length": "20971521" } }), 413],
        ] as const) {
            const e = event(path, { method: "GET" });
            vi.mocked(e.fetch).mockResolvedValue(source);
            expect((await GET(e)).status).toBe(expected);
        }
    });
});

describe("private track uploads", () => {
    function upload() {
        const form = new FormData();
        form.set("name", "Member route");
        form.set("file", new Blob(["<kml/>"]), "track.kml");
        return form;
    }
    it("converts the file and forwards a member's credential without opening draft creation", async () => {
        mocks.permissions.mockResolvedValue({ canOperate: false, canReview: false });
        mocks.convert.mockResolvedValue({ gpxFile: new Blob(["<gpx/>"]) });
        const e = event("personal-tracks", { body: upload() });
        const response = await POST(e);
        expect(response.status).toBe(200);
        expect(response.headers.get("cache-control")).toBe("private, no-store");
        const [target, init] = vi.mocked(e.fetch).mock.calls[0];
        expect(String(target)).toBe("https://database.example/operations/personal-tracks");
        expect(new Headers(init?.headers).get("authorization")).toBe(token);
        const body = init?.body as FormData;
        expect(body.get("name")).toBe("Member route");
        expect(await (body.get("file") as File).text()).toBe("<gpx/>");
        expect(mocks.permissions).not.toHaveBeenCalled();
        expect((await POST(event("drafts", { body: "{}", type: "application/json" }))).status).toBe(403);
    });
    it("rejects anonymous, cross-origin and unsupported requests before conversion", async () => {
        for (const [e, status] of [
            [event("personal-tracks", { authenticated: false, method: "GET" }), 401],
            [event("personal-tracks", { authenticated: false, body: upload() }), 401],
            [event("personal-tracks", { origin: "https://elsewhere.example", body: upload() }), 403],
            [event("personal-tracks", { method: "PUT", body: upload() }), 404],
            [event("personal-tracks/track0000000001/track", { body: upload() }), 404],
            [event("personal-tracks", { body: "{}", type: "application/json" }), 400],
        ] as const) {
            expect((await POST(e)).status).toBe(status);
            expect(e.fetch).not.toHaveBeenCalled();
        }
        expect(mocks.convert).not.toHaveBeenCalled();
    });
    it.each(["owner", "public", "name"])("rejects unexpected or duplicate %s fields", async key => {
        const form = upload();
        form.append(key, "other");
        const e = event("personal-tracks", { body: form });
        expect((await POST(e)).status).toBe(400);
        expect(mocks.convert).not.toHaveBeenCalled();
        expect(e.fetch).not.toHaveBeenCalled();
    });
    it("preserves size errors and never saves failed conversions", async () => {
        mocks.convert.mockRejectedValue(new FileTooLargeError());
        const e = event("personal-tracks", { body: upload() });
        expect((await POST(e)).status).toBe(413);
        expect(e.fetch).not.toHaveBeenCalled();
    });
});

describe("member publishing", () => {
    const apply = "personal-tracks/track0000000001/draft";
    const draft = "personal-drafts/draft0000000001";
    const json = { body: "{}", type: "application/json" };
    it("scopes publication history to the current user and the requested trail IDs", async () => {
        const e = event("personal-publications", { method: "GET" });
        e.url.search = "?trails=trail0000000001,trail0000000002&owner=someone-else";
        expect((await GET(e)).status).toBe(200);
        const [target, init] = vi.mocked(e.fetch).mock.calls[0];
        expect(String(target)).toBe("https://database.example/operations/personal-publications?trails=trail0000000001%2Ctrail0000000002");
        expect(new Headers(init?.headers).get("authorization")).toBe(token);
        expect(mocks.permissions).not.toHaveBeenCalled();
    });
    it("only permits explicit member routes and forwards changes as the signed-in user", async () => {
        mocks.permissions.mockResolvedValue({ canOperate: false, canReview: false });
        for (const e of [
            event(apply, json), event(draft, { method: "GET" }), event(`${draft}/track`, { method: "GET" }),
            event(draft, { ...json, method: "PUT", body: JSON.stringify({ revision: 1, name: "Title", document: doc }) }),
            event(`${draft}/submit`, { ...json, body: JSON.stringify({ revision: 2 }) }),
        ]) {
            expect((await POST(e)).status).toBe(200);
            const [target, init] = vi.mocked(e.fetch).mock.calls[0];
            expect(String(target)).toBe(`https://database.example/operations/${e.params.path}`);
            expect(new Headers(init?.headers).get("authorization")).toBe(token);
        }
        expect(mocks.permissions).not.toHaveBeenCalled();
    });
    it("rejects role escalation, mismatched requests and attempts to replace the source", async () => {
        for (const [e, status] of [
            [event(apply, { ...json, authenticated: false }), 401],
            [event(apply, { ...json, origin: "https://other.example" }), 403],
            [event(apply, { ...json, body: '{"owner":"other"}' }), 400],
            [event(draft, { method: "GET", authenticated: false }), 401],
            [event("personal-publications", { method: "GET", authenticated: false }), 401],
            [event("personal-publications", json), 404],
            [event("personal-drafts", json), 404], [event(`${draft}/decision`, json), 404],
            [event(`${draft}/track`, { body: new FormData() }), 404],
            [event(`${draft}/submit`, { body: new FormData() }), 400],
            [event(`${draft}/assets`, json), 400],
        ] as const) {
            expect((await POST(e)).status).toBe(status);
            expect(e.fetch).not.toHaveBeenCalled();
        }
    });
    it("validates asset revisions without converting an image as a track", async () => {
        const form = new FormData();
        form.set("file", new Blob(["photo"]), "photo.jpg");
        expect((await POST(event(`${draft}/assets`, { body: form }))).status).toBe(400);
        form.set("revision", "1");
        expect((await POST(event(`${draft}/assets`, { body: form }))).status).toBe(200);
        expect(mocks.convert).not.toHaveBeenCalled();
    });
});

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
