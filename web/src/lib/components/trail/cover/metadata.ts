import type { CoverTrail } from "./track";
import { searchLocationReverseStructured } from "#lib/stores/search_store.ts";

// Uploads and reverse lookups use "city, state[, country]". Keep authored place names intact.
export function regionLabel(location: string) {
    const parts = location.trim().split(/\s*[,，]\s*/).filter(Boolean);
    if (parts.length > 1 && /^(中国|中國|China)$/i.test(parts.at(-1)!)) parts.pop();
    if (parts.length === 2 && /[\u4e00-\u9fff]/.test(parts[0])) {
        const [first, second] = parts;
        if (first === second) return first;
        if (/(省|自治区|自治區|特别行政区|特別行政區)$/.test(second) || /[区區县縣]$/.test(first)) return second + first;
        return first + second;
    }
    return parts.join(", ");
}

export function trailLocation(trail: CoverTrail) {
    const { region_province: province, region_city: city, region_district: district } = trail;
    const locality = city === province ? district : city;
    return trail.location?.trim() || [province, locality].filter(Boolean).join("");
}

export function coverByline(trail: CoverTrail, inferredRegion = "") {
    const author = trail.expand?.author;
    return [regionLabel(trailLocation(trail) || inferredRegion), trail.date?.slice(0, 10),
        author?.preferred_username?.trim() || author?.username?.trim()].filter(Boolean).join(" · ");
}

// Shared by visible covers only. Coarsen the public point and reuse in-flight requests
// as well as results, including when navigating from the plaza to the article.
const regions = new Map<string, Promise<string>>();
export function lookupCoverRegion(lat: number, lon: number) {
    const latitude = Number(lat.toFixed(2)), longitude = Number(lon.toFixed(2));
    const key = `${latitude},${longitude}`;
    const cached = regions.get(key);
    if (cached) return cached;
    const result = searchLocationReverseStructured(latitude, longitude)
        .then(location => location?.label ?? "")
        .catch(() => { regions.delete(key); return ""; });
    if (regions.size >= 100) regions.delete(regions.keys().next().value!);
    regions.set(key, result);
    return result;
}
