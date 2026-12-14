import type { InstanceSettings } from "#lib/models/instance_settings.ts";
import type { PageServerLoad } from "./$types";

export const load: PageServerLoad = async ({ locals }) => {
    let about = "";
    try {
        const instance = await locals.pb
            .collection("instance_settings")
            .getOne<InstanceSettings>("instancesetting", {
                fields: "about",
                requestKey: null,
                signal: AbortSignal.timeout(3000),
            });
        about = instance.about?.trim() ?? "";
    } catch (e) {
        console.warn("Failed to load the about text", e);
    }
    return { about };
};
