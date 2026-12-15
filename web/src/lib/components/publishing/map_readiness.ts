interface TileContentEvent {
    sourceDataType?: string;
    source?: {type?: string};
    tile?: {state?: string};
}
/** Engine load/idle and GeoJSON content do not prove the base map was downloaded. */
export function isLoadedMapTile(event: TileContentEvent): boolean {
    // MapLibre 6 emits individual successful tile data without sourceDataType.
    return (event.sourceDataType === undefined || event.sourceDataType === "content") && event.tile?.state === "loaded" &&
        (event.source?.type === "vector" || event.source?.type === "raster");
}
