import { error, redirect, type RequestEvent } from "@sveltejs/kit";
import { z } from "zod";
import { siteSections, type SiteSettings, type SiteSection } from "#lib/models/site_settings.ts";

const rules = z.array(z.object({ id: z.string().regex(/^[a-zA-Z0-9]{15}$/), visible: z.boolean() })).max(1000);
const siteSchema = z.object({
    revision: z.number().int().nonnegative(),
    canManageSite: z.boolean(),
    hasTiandituKey: z.boolean(),
    map: z.object({
        base: z.string(),
        mapFocus: z.enum(["trails", "location"]),
        location: z.object({ name: z.string(), lat: z.number(), lon: z.number() }).optional(),
        mapClusteringMaxZoom: z.number().int().min(0).max(22),
        showTrailStartMarker: z.boolean(),
        tilesets: z.array(z.object({ name: z.string(), url: z.string().url() })),
        terrain: z.object({ terrain: z.string(), hillshading: z.string() }),
    }),
    search: z.record(z.string(), z.enum(["general", "advanced"])),
    categories: z.object({ categories: rules, subcategories: rules }),
});

// Locals is request-scoped: a multi-search shares one read, never another session's grant.
const reads = new WeakMap<App.Locals, Promise<SiteSettings>>();
export function readSiteSettings(locals: App.Locals) {
    let read = reads.get(locals);
    if (!read) {
        read = locals.pb
            .send("/site/settings", { method: "GET", requestKey: null, signal: AbortSignal.timeout(3500) })
            .then((result) => siteSchema.parse(result))
            .catch(() => error(503, "site-settings-unavailable"));
        reads.set(locals, read);
    }
    return read;
}

export function siteSection(value: string): SiteSection {
    const section = siteSections.find((item) => item === value);
    if (!section) error(404, "Not found");
    return section;
}

export async function requireSiteAdmin({ locals, url }: Pick<RequestEvent, "locals" | "url">, page = false) {
    if (!locals.user?.id || !locals.pb.authStore.isValid || locals.user.id !== locals.pb.authStore.record?.id) {
        if (page) redirect(303, `/login?r=${encodeURIComponent(url.pathname + url.search)}`);
        error(401, "site-auth-required");
    }
    const site = await readSiteSettings(locals);
    if (!site.canManageSite) error(403, "site-admin-required");
    return site;
}
