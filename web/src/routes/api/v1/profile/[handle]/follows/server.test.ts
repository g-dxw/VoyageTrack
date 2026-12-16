import type { RequestEvent } from "@sveltejs/kit";
import { describe, expect, it, vi } from "vitest";
import { GET } from "./+server";

vi.mock("$app/env/private", () => ({ ORIGIN: "https://local.example" }));

function request(handle: string, query: string, authenticated = true) {
    const getList = vi.fn();
    const pb = {
        collection: vi.fn(() => ({ getList })),
        filter: vi.fn((predicate: string) => predicate),
        send: vi.fn().mockResolvedValue({ actor: { id: "owner", is_local: true } }),
    };
    const event = {
        params: { handle },
        url: new URL(`https://local.example/api/v1/profile/${handle}/follows?${query}`),
        locals: { pb, user: authenticated ? { id: "viewer" } : null },
        fetch: vi.fn(),
    } as unknown as RequestEvent;
    return { event, pb, getList };
}

describe("profile follow lists", () => {
    it.each([
        ["following", "follower", "followee"],
        ["followers", "followee", "follower"],
    ])("reads local %s through the viewer's access rules", async (type, owner, peer) => {
        const { event, pb, getList } = request("@hiker", `type=${type}&page=2`, false);
        const profile = { id: "peer", username: "Peer", preferred_username: "peer", is_local: true };
        getList.mockResolvedValue({
            page: 2,
            totalPages: 2,
            perPage: 10,
            totalItems: 12,
            items: [
                { expand: { [peer]: { ...profile, inbox: "internal", user: "not-public" } } },
                { id: "inaccessible-peer-without-expansion" },
            ],
        });

        const response = await GET(event);
        expect(pb.send).toHaveBeenCalledOnce();
        expect(pb.collection).toHaveBeenCalledWith("follows");
        const filter = `${owner}={:id} && status='accepted'`;
        expect(pb.filter).toHaveBeenCalledWith(filter, { id: "owner" });
        expect(getList).toHaveBeenCalledWith(2, 10, expect.objectContaining({ expand: peer, filter }));
        expect(response.headers.get("Cache-Control")).toBe("private, no-store");
        expect(await response.json()).toEqual({ page: 2, totalPages: 2, perPage: 10, totalItems: 12, items: [profile] });
    });

    it("forwards the original cursor for a signed-in remote request", async () => {
        const query = new URLSearchParams({ type: "followers", cursor: "https://remote.example/followers?page=2" });
        const { event, pb } = request("@lee@remote.example", query.toString());
        const result = { items: [], next: "https://remote.example/followers?page=3" };
        pb.send.mockResolvedValue(result);
        expect(await (await GET(event)).json()).toEqual(result);
        expect(pb.send).toHaveBeenCalledWith(`/remote/profile/%40lee%40remote.example/follows?${query}`, {
            method: "GET",
            fetch: event.fetch,
        });
        expect(pb.collection).not.toHaveBeenCalled();
    });

    it("does not resolve a remote handle for an anonymous viewer", async () => {
        const { event, pb } = request("@lee@remote.example", "type=following", false);
        expect((await GET(event)).status).toBe(401);
        expect(pb.send).not.toHaveBeenCalled();
    });
});
