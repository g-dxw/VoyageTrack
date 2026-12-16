import { readSiteSettings } from "./site_settings.ts";
import type { RequestEvent } from "@sveltejs/kit";

type MeiliFilter = string | string[] | undefined;

function quotedList(ids: string[]) {
    return `[${ids.map((id) => `'${id}'`).join(", ")}]`;
}

function meiliFilterParts(filter: unknown): string[] {
    if (!filter) {
        return [];
    }
    if (typeof filter === "string") {
        return filter.trim() ? [filter] : [];
    }
    if (Array.isArray(filter)) {
        return filter.flatMap((item) => meiliFilterParts(item));
    }

    return [];
}

function isIdOnlyDetailQuery(parts: string[]) {
    return parts.length > 0 && parts.every((part) => /\bid\s+IN\b/i.test(part));
}

async function trailPreferenceExclusions(event: RequestEvent) {
    const { categories, subcategories } = (await readSiteSettings(event.locals)).categories;
    return {
        hiddenCategoryIds: categories.filter(item => !item.visible).map(item => item.id),
        hiddenSubcategoryIds: subcategories.filter(item => !item.visible).map(item => item.id),
    };
}

export async function withTrailPreferenceMeiliFilter(
    event: RequestEvent,
    filter: MeiliFilter,
): Promise<MeiliFilter> {
    const parts = meiliFilterParts(filter);
    if (isIdOnlyDetailQuery(parts)) {
        return parts.length ? parts : undefined;
    }

    const { hiddenCategoryIds, hiddenSubcategoryIds } =
        await trailPreferenceExclusions(event);

    const preferenceParts: string[] = [];
    if (hiddenCategoryIds.length) {
        preferenceParts.push(
            `(category_id IS NULL OR category_id NOT IN ${quotedList(hiddenCategoryIds)})`,
        );
    }
    if (hiddenSubcategoryIds.length) {
        preferenceParts.push(
            `(subcategory_id IS NULL OR subcategory_id NOT IN ${quotedList(hiddenSubcategoryIds)})`,
        );
    }

    const nextParts = [...parts, ...preferenceParts];
    if (!nextParts.length) {
        return undefined;
    }

    return nextParts;
}

function pbNotEqualsAll(field: string, ids: string[]) {
    return ids.map((id) => `${field} != "${id}"`).join(" && ");
}

export async function withTrailPreferencePocketBaseFilter(
    event: RequestEvent,
    filter?: string,
) {
    const { hiddenCategoryIds, hiddenSubcategoryIds } =
        await trailPreferenceExclusions(event);

    if (!hiddenCategoryIds.length && !hiddenSubcategoryIds.length) return filter;
    const parts = filter?.trim() ? [`(${filter})`] : [];
    if (hiddenCategoryIds.length) {
        parts.push(
            `(category = "" || (${pbNotEqualsAll("category", hiddenCategoryIds)}))`,
        );
    }
    if (hiddenSubcategoryIds.length) {
        parts.push(
            `(subcategory = "" || (${pbNotEqualsAll("subcategory", hiddenSubcategoryIds)}))`,
        );
    }

    return parts.length ? parts.join(" && ") : undefined;
}
