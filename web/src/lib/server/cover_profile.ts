import { error } from "@sveltejs/kit";
import { ClientResponseError } from "pocketbase";
import { readCoverTrack } from "#lib/components/trail/cover/track.ts";
import { assertGpxWithinServerLimits } from "#lib/util/gpx_util.ts";
import { withParseSlot } from "./parse_slot.ts";
import { readBoundedRequestText } from "./request_body.ts";

/** Only sample a file after the caller has checked access to the underlying track. */
export function coverProfile(response: Response, limit: number) {
    return withParseSlot(async () => {
        const xml = await readBoundedRequestText(response, limit);
        try {
            assertGpxWithinServerLimits(xml);
            const track = readCoverTrack(xml, 480);
            if (track) return track;
        } catch {
            // Never include metadata, notes or raw parser errors in a card response.
        }
        error(422, "operations_invalid_track");
    }).catch(cause => {
        // A full queue or an excessive Content-Length rejects before a reader is attached.
        if (!response.bodyUsed) void response.body?.cancel().catch(() => {});
        if (cause instanceof ClientResponseError && cause.status === 503) error(503, "operations_unavailable");
        throw cause;
    });
}
