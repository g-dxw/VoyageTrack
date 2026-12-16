import type { ArticleDocument, Asset, ContentBlock } from "#lib/models/operations.ts";

export function copyDocument(document: ArticleDocument): ArticleDocument {
    return {
        summary: document.summary,
        coverAssetId: document.coverAssetId,
        ...(document.details ? { details: { ...document.details, tags: [...document.details.tags] } } : {}),
        blocks: document.blocks.map(block => ({
            ...block,
            ...(block.assetIds ? { assetIds: [...block.assetIds] } : {}),
            ...(block.point ? { point: { ...block.point } } : {}),
        })),
    };
}

export function referencedAssetIds(document: ArticleDocument): Set<string> {
    return new Set([
        ...(document.coverAssetId ? [document.coverAssetId] : []),
        ...document.blocks.flatMap(block => block.assetIds ?? []),
    ]);
}

export function moveBlock(document: ArticleDocument, id: string, direction: -1 | 1): ArticleDocument {
    const next = copyDocument(document);
    const index = next.blocks.findIndex(block => block.id === id);
    const destination = index + direction;
    if (index < 0 || destination < 0 || destination >= next.blocks.length) return next;
    const [block] = next.blocks.splice(index, 1);
    next.blocks.splice(destination, 0, block);
    return next;
}

export function mediaBlock(id: string, assets: readonly Asset[], title = ""): ContentBlock {
    return { id, type: "media", title, assetIds: [...new Set(assets.map(asset => asset.id))] };
}

export function selectedAssets(assets: readonly Asset[], ids: readonly string[]): Asset[] {
    const byId = new Map(assets.map(asset => [asset.id, asset]));
    return ids.flatMap(id => byId.get(id) ?? []);
}

export function moveImage(ids: readonly string[], index: number, direction: -1 | 1) {
    const result = [...ids];
    const target = index + direction;
    if (index >= 0 && index < ids.length && target >= 0 && target < ids.length) {
        [result[index], result[target]] = [result[target], result[index]];
    }
    return result;
}

export function newContentBlock(id: string, type: ContentBlock["type"], title = ""): ContentBlock {
    if (type === "text") return { id, type, title, html: "" };
    if (type === "waypoint") return { id, type, title, assetIds: [], point: { name: "", description: "" } };
    return { id, type, title, assetIds: [] };
}

export function serializedEditor(name: string, document: ArticleDocument): string {
    return JSON.stringify({ name, document: copyDocument(document) });
}

export function mediaFileIsSupported(file: Pick<File, "name" | "type">): boolean {
    return ["image/jpeg", "image/png", "image/webp", "image/svg+xml"].includes(file.type)
        || /\.(?:jpe?g|png|webp|svg)$/i.test(file.name);
}
