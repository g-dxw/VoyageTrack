import type { TrailFilter } from "#lib/models/trail.ts";
import type { Category } from "#lib/models/category.ts";
import { normalizeCategoryName } from "#lib/util/category_util.ts";

export function plazaQuery(url: URL, categories: Category[] = []) {
    const q = (url.searchParams.get("q") ?? "").trim().slice(0, 200);
    const categoryValue = url.searchParams.get("category") ?? "";
    const category = categories.find(item => item.id === categoryValue || normalizeCategoryName(item.name) === normalizeCategoryName(categoryValue))?.id ?? "";
    const rawDifficulty = url.searchParams.get("difficulty") ?? "";
    const difficulty = ["easy", "moderate", "difficult"].includes(rawDifficulty) ? rawDifficulty : "";
    const rawDistance = url.searchParams.get("distance") ?? "";
    const distance = ["short", "medium", "long"].includes(rawDistance) ? rawDistance : "";
    const rawSort = url.searchParams.get("sort") ?? "-created";
    const sort = ["-created", "name", "distance", "-distance"].includes(rawSort) ? rawSort : "-created";
    const page = Math.min(10000, Math.max(1, Number.parseInt(url.searchParams.get("page") ?? "1", 10) || 1));
    const filters = ["public = true"];
    if (q) filters.push(`name ~ ${JSON.stringify(q)}`);
    if (category) filters.push(`category = ${JSON.stringify(category)}`);
    if (difficulty) filters.push(`difficulty = ${JSON.stringify(difficulty)}`);
    if (distance === "short") filters.push("distance <= 10000");
    if (distance === "medium") filters.push("distance > 10000 && distance <= 20000");
    if (distance === "long") filters.push("distance > 20000");
    return { q, category, difficulty, distance, sort, page, filter: filters.map(value => `(${value})`).join(" && ") };
}

/** Public map searches must not inherit consumer/private snapshot filters. */
export function publicMapFilter(filter: TrailFilter): TrailFilter {
    return {...filter, public:true, private:false, shared:undefined, liked:false, completed:undefined, author:""};
}
