import type { Asset, ContentBlock } from "#lib/models/operations.ts";

/** Only the application-owned, permission checked asset route is a media source. */
export function publicationAssetURL(asset: Pick<Asset, "url"> | undefined): string {
    const url = asset?.url ?? "";
    return /^\/api\/v1\/operations\/assets\/[A-Za-z0-9]{15}\/[^/?#]+$/.test(url) ? url : "";
}

export function assetsForBlock(block: ContentBlock, assets: readonly Asset[]): Asset[] {
    const byID = new Map(assets.map(asset => [asset.id, asset]));
    return (block.assetIds ?? []).flatMap(id => {
        const asset = byID.get(id);
        return asset && publicationAssetURL(asset) ? [asset] : [];
    });
}

export function sectionTitle(block: ContentBlock): string {
    return block.title.trim() || block.point?.name.trim() || "";
}
