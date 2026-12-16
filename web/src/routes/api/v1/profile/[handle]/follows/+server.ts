import { ORIGIN } from "$app/env/private";
import type { RequestEvent } from "@sveltejs/kit";
import { ClientResponseError } from "pocketbase";

import type { Follow } from "#lib/models/follow.ts";
import { RecordListOptionsSchema } from "#lib/models/api/base_schema.ts";
import { getActorResponseForHandle } from "#lib/util/activitypub_server_util.ts";
import { isRemoteHandle } from "#lib/util/activitypub_util.ts";
import { handleError } from "#lib/util/api_util.ts";

const headers = { "Cache-Control": "private, no-store", Vary: "Cookie, Authorization" };

/**
 * @swagger
 * /api/v1/profile/{handle}/follows:
 *   get:
 *     summary: Get profile follows
 *     tags:
 *       - Profiles
 *     parameters:
 *       - in: path
 *         name: handle
 *         required: true
 *         schema:
 *           type: string
 *       - in: query
 *         name: page
 *         schema:
 *           type: integer
 *       - in: query
 *         name: cursor
 *         description: The `next` value of the previous page
 *         schema:
 *           type: string
 *       - in: query
 *         name: perPage
 *         schema:
 *           type: integer
 *       - in: query
 *         name: sort
 *         schema:
 *           type: string
 *       - in: query
 *         name: filter
 *         schema:
 *           type: string
 *     responses:
 *       200:
 *         description: List of follows for the profile
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ListResult'
 *       400:
 *         description: Bad Request
 *       401:
 *         description: Unauthorized (remote handles require login)
 *       500:
 *         description: Internal Server Error
 */
export async function GET(event: RequestEvent) {
    try {
        const handle = event.params.handle!;
        const remote = isRemoteHandle(handle, ORIGIN!);
        if (remote && !event.locals.user) {
            throw new ClientResponseError({ status: 401, response: { message: "Unauthorized" } });
        }
        if (!remote) {
            // Local profiles should not require a public network round-trip back to this server.
            // Use the caller's PocketBase rules, just like the local ActivityPub collections.
            const { actor } = await getActorResponseForHandle(event, handle);
            if (actor.is_local && actor.id) {
                const { page = 1 } = RecordListOptionsSchema.pick({ page: true }).parse(
                    Object.fromEntries(event.url.searchParams)
                );
                const following = event.url.searchParams.get("type") === "following";
                const owner = following ? "follower" : "followee";
                const peer = following ? "followee" : "follower";
                const result = await event.locals.pb.collection("follows").getList<Follow>(Math.max(1, page), 10, {
                    filter: event.locals.pb.filter(`${owner}={:id} && status='accepted'`, { id: actor.id }),
                    sort: "-created,id",
                    expand: peer,
                });
                const items = result.items.flatMap((row) => {
                    const person = row.expand?.[peer];
                    if (!person) return [];
                    const { id, username, preferred_username, domain, icon, is_local } = person;
                    return [{ id, username, preferred_username, domain, icon, is_local }];
                });
                return Response.json({ ...result, items }, { headers });
            }
        }
        const follows = await event.locals.pb.send(
            `/remote/profile/${encodeURIComponent(handle)}/follows?` + event.url.searchParams,
            {
                method: "GET",
                fetch: event.fetch,
            }
        );
        return Response.json(follows, { headers });
    } catch (e) {
        return handleError(e);
    }
}
