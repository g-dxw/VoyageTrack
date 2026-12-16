<script lang="ts">
    import type { Trail } from "#lib/models/trail.ts";
    import type GPX from "#lib/models/gpx/gpx.ts";
    import type { Waypoint } from "#lib/models/waypoint.ts";
    import type { MapOptions, Map, MapSourceDataEvent } from "maplibre-gl";
    import MapWithElevationMaplibre from "#lib/components/trail/map_with_elevation_maplibre.svelte";
    import { _ } from "svelte-i18n";
    import { onDestroy } from "svelte";
    import { isLoadedMapTile } from "./map_readiness";
    import { hasElevation, mapPreviewTrail, mapPreviewWaypoints } from "./map_preview";
    let {trails = [],gpx,waypoints,showElevation = true,showTerrain = false,showSandboxControl = false,showStyleSwitcher = true,showFullscreen = true,mapOptions,activeTrail = 0}: {trails?:Trail[];gpx?:GPX;waypoints?:Waypoint[];showElevation?:boolean;showTerrain?:boolean;showSandboxControl?:boolean;showStyleSwitcher?:boolean;showFullscreen?:boolean;mapOptions?:Partial<MapOptions>;activeTrail?:number|null} = $props();
    const renderedTrails = $derived(gpx ? [mapPreviewTrail(gpx)] : trails);
    // An explicit empty list means the author removed every waypoint.
    const renderedWaypoints = $derived(waypoints ?? (gpx ? mapPreviewWaypoints(gpx) : []));
    let attempt = $state(0);
    let baseTilesLoaded = $state(false);
    let slow = $state(false);
    let mapError = $state(false);
    const mapStatus = $derived(mapError || slow ? "error" : baseTilesLoaded ? "ready" : "loading");
    let detachMap: (() => void) | undefined;
    $effect(() => {
        void attempt;
        baseTilesLoaded = false; slow = false; mapError = false;
        const timeout = setTimeout(() => { if (!baseTilesLoaded) slow = true; },12000);
        return () => clearTimeout(timeout);
    });
    function observeMap(map:Map) {
        detachMap?.();
        let receivedTileContent = false;
        const complete = () => {
            if (receivedTileContent && map.areTilesLoaded()) { baseTilesLoaded = true; slow = false; }
        };
        const content = (event:MapSourceDataEvent) => {
            if (isLoadedMapTile(event)) receivedTileContent = true;
            complete();
        };
        // Register before initialization: style, tile and renderer failures may precede load.
        map.on("sourcedata",content);
        map.on("idle",complete);
        detachMap = () => { map.off("sourcedata",content); map.off("idle",complete); };
    }
    function retry() { detachMap?.(); detachMap = undefined; attempt += 1; }
    onDestroy(() => detachMap?.());
</script>
<div class="relative h-full min-h-0 w-full overflow-hidden" aria-label={$_("publishing-map-preview")} data-testid="readonly-map-frame" data-map-state={mapStatus} aria-busy={mapStatus === "loading"}>
    {#key attempt}<MapWithElevationMaplibre trails={renderedTrails} waypoints={renderedWaypoints} showElevation={showElevation && (!gpx || hasElevation(gpx))} {showTerrain} {showSandboxControl} {showStyleSwitcher} {showFullscreen} {mapOptions} {activeTrail} showInfoPopup={false} fitBounds="instant" onmapcreated={observeMap} onmaperror={() => mapError = true} />{/key}
    {#if mapStatus === "loading"}<div class="pointer-events-none absolute bottom-3 left-3 z-10 flex items-center gap-2 rounded-lg border border-input-border bg-background px-3 py-2 text-sm shadow-sm" role="status"><i class="fa fa-spinner animate-spin motion-reduce:animate-none" aria-hidden="true"></i>{$_("publishing-map-loading")}</div>
    {:else if mapStatus === "error"}<div class="absolute inset-x-3 top-3 z-10 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-input-border bg-background p-3 text-sm shadow-sm" role="status"><p>{$_("publishing-map-load-notice")}</p><button class="btn-secondary min-h-11 shrink-0" onclick={retry}>{$_("publishing-retry-map")}</button></div>{/if}
</div>
