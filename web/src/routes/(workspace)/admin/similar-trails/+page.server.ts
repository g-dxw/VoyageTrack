import { z } from "zod";
import { operationsHeaders, requireOperationsRole } from "#lib/server/operations.ts";
import { handleFromRecordWithIRI } from "#lib/util/activitypub_util.ts";
import { Collection } from "#lib/util/api_util.ts";
import type { PageServerLoad } from "./$types";

const suggestions = z.object({
    groups: z.array(
        z.object({
            groupId: z.string(),
            trailIds: z.array(z.string().min(1)).min(2),
            targetTrailId: z.string(),
            indirect: z.boolean(),
        })
    ),
});

type Track = {
    id: string;
    name: string;
    date: string;
    distance: number;
    iri?: string;
    expand?: { author?: { preferred_username: string } };
};

export const load: PageServerLoad = async (event) => {
    await requireOperationsRole(event, "operator");
    event.setHeaders(operationsHeaders);
    event.depends("app:similar-trails");
    const { pb } = event.locals;
    try {
        // Go scopes this read-only scan to authored tracks and editable shares. Never
        // forward browser input to the merge service or enable the legacy write API.
        const { groups } = suggestions.parse(
            await pb.send("/trail-merge/suggest", {
                method: "POST",
                body: { mode: "maintenance-groups" },
                requestKey: null,
            })
        );
        const ids = [...new Set(groups.flatMap((group) => group.trailIds))];
        const byId = new Map<string, Track>();
        // Limit filter length and avoid loading an entire GPX or one record per request.
        for (let i = 0; i < ids.length; i += 50) {
            const tracks = await pb.collection(Collection.trails).getFullList<Track>({
                filter: ids
                    .slice(i, i + 50)
                    .map((id) => pb.filter("id = {:id}", { id }))
                    .join(" || "),
                expand: "author",
                fields: "id,name,date,distance,iri,expand.author.preferred_username",
                requestKey: null,
            });
            for (const track of tracks) byId.set(track.id, track);
        }
        return {
            groups: groups.map((group) => ({
                id: group.groupId,
                indirect: group.indirect,
                tracks: group.trailIds.map((id) => {
                    const track = byId.get(id);
                    if (!track?.expand?.author?.preferred_username) throw new Error("Missing track details");
                    return {
                        id,
                        name: track.name,
                        date: track.date,
                        distance: track.distance,
                        suggested: id === group.targetTrailId,
                        href: `/trail/view/${handleFromRecordWithIRI(track)}/${id}`,
                    };
                }),
            })),
        };
    } catch {
        // A failed scan must not look like a successful scan with no matches.
        return { groups: null };
    }
};
