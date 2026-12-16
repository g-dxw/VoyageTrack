import { trailSearchFilters } from "./trail_search_settings.ts";
import type { TrailSearchFilterSections } from "./trail_search_settings.ts";

export const siteSections = ["map", "search", "categories"] as const;
export type SiteSection = (typeof siteSections)[number];
export const siteSearchFilters = trailSearchFilters.filter((item) =>
    ["activity", "distance", "difficulty", "tags", "gain", "loss", "date"].includes(item.id)
);
export const plazaFilters = { category: "activity", difficulty: "difficulty", distance: "distance" } as const;

export interface CategoryRule {
    id: string;
    visible: boolean;
}
export interface SiteSettings {
    revision: number;
    hasTiandituKey: boolean;
    canManageSite: boolean;
    map: {
        base: string;
        mapFocus: "trails" | "location";
        location?: { name: string; lat: number; lon: number };
        mapClusteringMaxZoom: number;
        showTrailStartMarker: boolean;
        tilesets: { name: string; url: string }[];
        terrain: { terrain: string; hillshading: string };
    };
    search: TrailSearchFilterSections;
    categories: { categories: CategoryRule[]; subcategories: CategoryRule[] };
}

export function defaultSiteSettings(): SiteSettings {
    return {
        revision: 0,
        hasTiandituKey: false,
        canManageSite: false,
        map: {
            base: "OpenFreeMap",
            mapFocus: "trails",
            mapClusteringMaxZoom: 11,
            showTrailStartMarker: false,
            tilesets: [],
            terrain: { terrain: "", hillshading: "" },
        },
        search: {},
        categories: { categories: [], subcategories: [] },
    };
}

// Stable database IDs, not translated labels or the administrator's preferences.
// New catalog entries follow the configured ones; deleted entries drop out.
export function orderedCatalog<T extends { id: string }>(items: T[], rules: CategoryRule[]) {
    const order = new Map(rules.map((rule, index) => [rule.id, { index, visible: rule.visible }]));
    return items
        .map((item) => ({ ...item, visible: order.get(item.id)?.visible ?? true }))
        .sort((a, b) => (order.get(a.id)?.index ?? rules.length) - (order.get(b.id)?.index ?? rules.length));
}
