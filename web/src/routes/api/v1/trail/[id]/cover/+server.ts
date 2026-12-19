import { error, json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import type { Trail } from "#lib/models/trail.ts";
import { useMapCover } from "#lib/components/trail/cover/track.ts";
import { coverProfile } from "#lib/server/cover_profile.ts";
import { gpxFieldLimit } from "#lib/server/gpx_field_limit.ts";

/** Visible cards need a small height profile, not an entire GPX with timestamps and waypoint notes. */
export const GET: RequestHandler = async ({ params, locals, fetch }) => {
    if (!/^[a-zA-Z0-9]{15}$/.test(params.id)) error(404);
    const trail = await locals.pb.collection("trails").getOne<Trail>(params.id, {
        fields: "id,public,gpx,photos", requestKey: null,
    }).catch(() => null);
    if (!trail?.gpx || !useMapCover(trail) || !/^[\w.-]+\.gpx$/i.test(trail.gpx)) error(404);
    const response = await fetch(`/api/v1/files/trails/${params.id}/${encodeURIComponent(trail.gpx)}`);
    if (!response.ok) error(404);
    const track = await coverProfile(response, await gpxFieldLimit());
    return json(track, { headers: { "Cache-Control": "private, no-store" } });
};
