<script lang="ts">
    import type { SiteSettings } from "#lib/models/site_settings.ts";
    import { page } from "$app/state";
    import directionCaret from "#lib/assets/svgs/caret-right-solid.svg";
    import {
        DEFAULT_MAP_CENTER,
        DEFAULT_MAP_ZOOM,
    } from "#lib/config/map.ts";
    import GPX from "#lib/models/gpx/gpx.ts";
    import type { Trail } from "#lib/models/trail.ts";
    import type { Waypoint } from "#lib/models/waypoint.ts";
    import { theme } from "#lib/stores/theme_store.ts";
    import { findStartAndEndPoints } from "#lib/util/geojson_util.ts";
    import {
        createMarkerFromWaypoint,
        createPopupFromTrail,
        FontawesomeMarker,
    } from "#lib/util/maplibre_util.ts";
    import { decodePolyline } from "#lib/util/polyline_util.ts";
    import {
        padSandboxBounds,
        type SandboxBounds,
    } from "#lib/util/sandbox_util.ts";
    import type { ElevationProfileControl } from "#lib/vendor/maplibre-elevation-profile/elevationprofile-control.ts";
    import { FullscreenControl } from "#lib/vendor/maplibre-fullscreen/fullscreen-control.ts";
    import MaplibreGraticule from "#lib/vendor/maplibre-graticule/maplibre-graticule.ts";
    import { CaretLayer } from "#lib/vendor/maplibre-layer-manager/caret-layer.ts";
    import { ClusterLayer } from "#lib/vendor/maplibre-layer-manager/cluster-layer.ts";
    import {
        baseMapStyles as builtInStyles,
    } from "#lib/vendor/maplibre-layer-manager/layers.ts";
    import { LayerManager } from "#lib/vendor/maplibre-layer-manager/maplibre-layer-manager.ts";
    import type { OverpassPopupActionFactory } from "#lib/vendor/maplibre-layer-manager/overpass-layer.ts";
    import { PreviewLayer } from "#lib/vendor/maplibre-layer-manager/preview-layer.ts";
    import SandboxTerrainThree from "./sandbox_terrain_three.svelte";
    import { TerrainLayer } from "#lib/vendor/maplibre-layer-manager/terrain-layer.ts";
    import { TrailLayer, type TrailPresentation } from "#lib/vendor/maplibre-layer-manager/trail-layer.ts";
    import { StyleSwitcherControl } from "#lib/vendor/maplibre-style-switcher/style-switcher-control.ts";
    import { ensureTrailheadImages, withTrailheadIcons } from "#lib/util/trailhead_marker.ts";
    import type { Feature, FeatureCollection, GeoJSON } from "geojson";
    import * as M from "maplibre-gl";
    import "maplibre-gl/dist/maplibre-gl.css";
    import "#lib/util/maplibre_worker.ts";
    import { onDestroy, onMount, untrack } from "svelte";
    import { _ } from "svelte-i18n";
    import { mapControlLocale } from "#lib/util/map_i18n.ts";

    interface Props {
        trails?: Trail[];
        presentation?: TrailPresentation;
        sandboxMode?: boolean;
        serverClusters?: GeoJSON.FeatureCollection;
        gpx?: GPX;
        waypoints?: Waypoint[];
        markers?: M.Marker[];
        map?: M.Map | null;
        drawing?: boolean;
        displayWaypoints?: boolean;
        showElevation?: boolean;
        autoShowElevation?: boolean;
        shortcutsPaused?: boolean;
        showInfoPopup?: boolean;
        showClusterPopups?: boolean;
        showGrid?: boolean;
        showStyleSwitcher?: boolean;
        showFullscreen?: boolean;
        showTerrain?: boolean;
        showSandboxControl?: boolean;
        scalePosition?: M.ControlPosition;
        fitBounds?: "animate" | "instant" | "off";
        onmarkerdragend?:
            | ((marker: M.Marker, wpId?: string) => void)
            | undefined;
        elevationProfileContainer?: string | HTMLDivElement | undefined;
        printElevationProfile?: boolean;
        showElevationWaypointMarkers?: boolean;
        mapOptions?: Partial<M.MapOptions> | undefined;
        activeTrail?: number | null;
        clusterTrails?: boolean;
        onsegmentdragend?: (data: {
            segment: number;
            event: M.MapMouseEvent;
        }) => void;
        onsegmentclick?: (data: {
            segment: number;
            event: M.MapMouseEvent;
        }) => void;
        onselect?: (trail: Trail) => void;
        onunselect?: (trail: Trail) => void;
        onfullscreen?: () => void;
        onmoveend?: (map: M.Map) => void;
        onzoom?: (map: M.Map) => void;
        onclick?: (event: M.MapMouseEvent & Object) => void;
        oncontextmenu?: (event: M.MapMouseEvent & Object) => void;
        onUnclusteredClick?: (
            event: M.MapMouseEvent & Object,
            trail: Trail,
        ) => void;
        oninit?: (map: M.Map) => void;
        onmapcreated?: (map: M.Map) => void;
        onmaperror?: () => void;
        autoGeolocateOnDrawing?: boolean;
        buildPoiAnchorAction?: OverpassPopupActionFactory;
    }

    let {
        trails = [],
        presentation,
        sandboxMode = $bindable(false),
        serverClusters = undefined,
        waypoints = [],
        markers = $bindable([]),
        map = $bindable(),
        drawing = false,
        displayWaypoints = true,
        showElevation = true,
        autoShowElevation = true,
        shortcutsPaused = false,
        showInfoPopup = false,
        showClusterPopups = true,
        showGrid = false,
        showStyleSwitcher = true,
        showFullscreen = false,
        showTerrain = false,
        showSandboxControl = false,
        scalePosition = "top-left",
        fitBounds = "instant",
        elevationProfileContainer = undefined,
        printElevationProfile = false,
        showElevationWaypointMarkers = true,
        mapOptions = undefined,
        activeTrail = $bindable(0),
        clusterTrails = false,
        onmarkerdragend,
        onsegmentdragend,
        onsegmentclick,
        onselect,
        onunselect,
        onfullscreen,
        onmoveend,
        onzoom,
        onclick,
        oncontextmenu,
        onUnclusteredClick,
        oninit,
        onmapcreated,
        onmaperror,
        autoGeolocateOnDrawing = false,
        buildPoiAnchorAction = undefined,
    }: Props = $props();

    let mapContainer: HTMLDivElement;
    let epc: ElevationProfileControl;
    let graticule: MaplibreGraticule;

    let layerManager: LayerManager;
    let scale: { control: M.ScaleControl; position: M.ControlPosition } | undefined = $state.raw();
    $effect(() => {
        if (map && scale && scalePosition !== scale.position) {
            map.removeControl(scale.control);
            map.addControl(scale.control, scalePosition);
            scale.position = scalePosition;
        }
    });

    let elevationMarker: FontawesomeMarker;

    let draggingSegment: number | null = null;

    let hoveringTrail: boolean = false;

    let mapLoaded: boolean = $state(false);
    let terrainEnabled: boolean | null = null;
    let mapView = $state<"map" | "sandbox">("map");
    const siteMap: SiteSettings["map"] | undefined = $derived(page.data.siteSettings?.map);
    const baseMapStyles = $derived({
        ...(presentation?.base ? { [presentation.base.name]: presentation.base.style } : {}),
        ...builtInStyles,
        ...Object.fromEntries((siteMap?.tilesets ?? []).map(item => [item.name, item.url])),
    });
    let activeMapStyle = $state("");
    let sandboxStyleRefreshing = false;
    let sandboxBounds: M.LngLatBounds | null = null;
    let elevationProfileVisibilityPreference: boolean | null = null;
    let sandboxTerrain = $state<SandboxTerrainThree>();

    const trailColors = [
        "#3549bb", // blue
        "#ff7f0e", // orange
        "#2ca02c", // green
        "#d62728", // red
        "#9467bd", // purple
        "#8c564b", // brown
        "#e377c2", // pink
        "#373642", // gray
        "#fae455", // yellow
        "#17becf", // teal
    ];

    let clusterPopup: M.Popup | null = null;
    let clusterPopupTrail: string | undefined;
    let clusterHighlight: M.Marker | undefined;

    $effect(() => {
        const popups = showClusterPopups;
        untrack(() => {
            clusterHighlight?.remove();
            if (!popups) {
                clusterPopup?.remove();
                map?.off("mousemove", unHighlightClusterDistanceNotifier);
            }
        });
    });

    class SandboxControl implements M.IControl {
        private container = document.createElement("div");
        private button = document.createElement("button");
        private readonly onToggle: () => void;

        constructor(onToggle: () => void, enabled: boolean) {
            this.onToggle = onToggle;
            this.container.className = "maplibregl-ctrl maplibregl-ctrl-group";
            this.button.type = "button";
            this.button.className = "maplibregl-ctrl-icon";
            this.button.innerHTML = '<i class="fa fa-cube" aria-hidden="true"></i>';
            this.button.title = enabled
                ? $_("toggle-3d-sandbox")
                : $_("sandbox-terrain-source-required");
            this.button.setAttribute("aria-label", $_("toggle-3d-sandbox"));
            this.button.disabled = !enabled;
            this.button.addEventListener("click", this.onToggle);
            this.container.appendChild(this.button);
        }

        onAdd() {
            return this.container;
        }

        onRemove() {
            this.button.removeEventListener("click", this.onToggle);
            this.container.remove();
        }

        setActive(active: boolean) {
            this.button.classList.toggle("active", active);
            this.button.setAttribute("aria-pressed", String(active));
        }
    }

    let sandboxControl: SandboxControl | undefined;

    let mapData = $derived(getData(trails, serverClusters));
    let gpxDataMap = $derived(mapData[0]);
    let clusterData = $derived(mapData[1]);
    let previewData = $derived(mapData[2]);

    $effect(() => {
        // Track dependencies for Svelte 5
        mapData;

        if (map && mapLoaded) {
            untrack(() => initMap(map?.loaded() ?? false));
        }
    });
    $effect(() => {
        adjustTrailFocus(activeTrail);
    });
    $effect(() => {
        toggleEpcTheme();
    });
    $effect(() => {
        if (drawing && map && layerManager) {
            untrack(() => startDrawing());
        } else if (map && layerManager) {
            untrack(() => stopDrawing());
        }
    });
    $effect(() => {
        // Register the grid's styledata listener after LayerManager's so the
        // grid still draws above the restored trail and other app layers.
        if (!mapLoaded) return;
        if (showGrid) {
            if (!graticule) {
                graticule = new MaplibreGraticule({
                    minZoom: 0,
                    maxZoom: 20,
                    showLabels: true,
                    labelType: "hdms",
                    labelSize: 10,
                    labelColor: "#858585",
                    longitudePosition: "top",
                    latitudePosition: "right",
                    paint: {
                        "line-opacity": 0.8,
                        "line-color": "rgba(0,0,0,0.2)",
                    },
                });
            }
            map?.addControl(graticule);
        } else {
            if (graticule) {
                map?.removeControl(graticule);
            }
        }
    });
    $effect(() => {
        waypoints;
        displayWaypoints;
        untrack(() => {
            syncWaypointMarkers();
            refreshElevationProfile();
        });
    });

    function getData(
        trails: Trail[],
        serverClusters?: GeoJSON.FeatureCollection
    ): [
        Record<string, FeatureCollection>,
        FeatureCollection,
        FeatureCollection,
    ] {
        let clusterData: FeatureCollection = serverClusters ?? {
            type: "FeatureCollection",
            features: [],
        };
        let previewData: FeatureCollection = {
            type: "FeatureCollection",
            features: [],
        };
        let gpxDataMap: Record<string, FeatureCollection> = {};

        trails.forEach((t) => {
            if (t.id) {
                // Use the same parsed segments for the 2D line, profile and 3D terrain.
                if (presentation) {
                    gpxDataMap[t.id] = presentation.data;
                    return;
                }
                let fc: FeatureCollection | null = null;
                if (t.expand?.gpx) {
                    fc = t.expand.gpx.toGeoJSON();
                } else if (t.expand?.gpx_data) {
                    fc = GPX.parse(t.expand.gpx_data).toGeoJSON();
                }

                if (fc) {
                    fc.features.forEach((f) => {
                        if (f.properties) {
                            f.properties.bounding_box_diagonal =
                                t.bounding_box_diagonal;
                        }
                    });
                    gpxDataMap[t.id] = fc;
                }
            }

            if (clusterTrails) {
                if (!serverClusters && t.lat !== undefined && t.lon !== undefined) {
                    clusterData.features.push({
                        id: t.id,
                        type: "Feature",
                        properties: {
                            trail: t.id,
                            bounding_box_diagonal: t.bounding_box_diagonal,
                            category_icon: t.expand?.category?.icon ?? "",
                            subcategory_id: t.subcategory ?? "",
                        },
                        geometry: {
                            type: "Point",
                            coordinates: [t.lon ?? 0, t.lat ?? 0],
                        },
                    } as Feature);
                }

                if (t.polyline) {
                    previewData.features.push({
                        id: t.id,
                        type: "Feature",
                        properties: {
                            trail: t.id,
                            bounding_box_diagonal: t.bounding_box_diagonal,
                            category_icon: t.expand?.category?.icon ?? "",
                            subcategory_id: t.subcategory ?? "",
                            color: trailColors[
                                hashStringToIndex(
                                    t.id ?? "",
                                    trailColors.length,
                                )
                            ],
                        },
                        geometry: {
                            type: "LineString",
                            coordinates: decodePolyline(t.polyline, 5),
                        },
                    });
                }
            }
        });

        return [gpxDataMap, clusterData, previewData];
    }

    function initMap(mapLoaded: boolean) {
        if (!map || !layerManager) {
            return;
        }

        refreshElevationProfile();
        syncElevationProfileVisibility();

        trails.forEach((t) => {
            const layerId = t.id!;
            addTrailLayer(t, layerId, 0, gpxDataMap[layerId]);
        });

        Object.entries(layerManager.layers).forEach(([id, layer]) => {
            if (!(layer instanceof TrailLayer)) {
                return;
            }
            const isStillVisible = trails.some((t) => t.id === id);
            if (!isStillVisible) {
                removeCaretLayer();
                removeTrailLayer(id);
            }
        });

        if (clusterTrails) {
            addPreviewLayer(previewData);
            addClusterLayer(clusterData);
        }

        if (!drawing && fitBounds !== "off") {
            const currentBboxes = Object.values(gpxDataMap)
                .map((d) => d.bbox)
                .filter((b) => b !== undefined);

            if (
                activeTrail !== null &&
                trails[activeTrail] &&
                mapLoaded &&
                gpxDataMap[trails[activeTrail].id!]
            ) {
                focusTrail(trails[activeTrail]);
            } else if (currentBboxes.length > 0) {
                flyToBounds();
            }
        } else if (drawing && activeTrail !== null && mapLoaded) {
            const activeId = trails[activeTrail]?.id;
            if (activeId && gpxDataMap[activeId]) {
                addCaretLayer(gpxDataMap[activeId]);
            }
        }
    }

    function syncHillshadingVisibility() {
        if (!map?.getLayer("hillshading")) {
            terrainEnabled = null;
            return;
        }

        const isTerrainEnabled = Boolean(map.getTerrain());
        if (isTerrainEnabled === terrainEnabled) {
            return;
        }

        map.setLayoutProperty(
            "hillshading",
            "visibility",
            isTerrainEnabled ? "visible" : "none",
        );
        terrainEnabled = isTerrainEnabled;
    }

    async function toggleSandboxMode() {
        if (!sandboxTerrain || !map || !siteMap?.terrain?.terrain) {
            return;
        }

        if (sandboxMode) {
            disableSandboxMode();
            return;
        }

        const bounds = getSandboxBounds();
        if (!bounds) {
            return;
        }

        sandboxMode = true;
        mapView = "sandbox";
        sandboxBounds = bounds;
        sandboxControl?.setActive(true);
        const boundsArray: SandboxBounds = [
            bounds.getWest(),
            bounds.getSouth(),
            bounds.getEast(),
            bounds.getNorth(),
        ];
        replaceTerrainLayer(boundsArray);
        map.setTerrain({ source: "terrain", exaggeration: 1.25 });

        const activeId = activeTrail !== null ? trails[activeTrail]?.id : null;
        await sandboxTerrain?.show(
            boundsArray,
            activeId ? gpxDataMap[activeId] : undefined,
            activeId ?? undefined,
        );
    }

    export async function selectMapView(view: "map" | "sandbox") {
        if (view === "sandbox") {
            if (!sandboxMode) {
                await toggleSandboxMode();
            }
            return;
        }

        if (sandboxMode) {
            disableSandboxMode();
        } else {
            mapView = "map";
        }
    }

    function disableSandboxMode() {
        if (!map) {
            return;
        }

        sandboxTerrain?.hide();
        sandboxMode = false;
        mapView = "map";
        sandboxBounds = null;
        sandboxControl?.setActive(false);
        map.setTerrain(null);
        replaceTerrainLayer();
        map.easeTo({ pitch: 0, bearing: 0, duration: 400 });
    }

    function handleSandboxError(error: Error) {
        console.error("Failed to create 3D sandbox", error);
        if (sandboxStyleRefreshing) {
            return;
        }
        disableSandboxMode();
    }

    async function refreshSandboxTexture() {
        if (!sandboxMode || !sandboxBounds || !map) {
            return;
        }

        const bounds: SandboxBounds = [
            sandboxBounds.getWest(),
            sandboxBounds.getSouth(),
            sandboxBounds.getEast(),
            sandboxBounds.getNorth(),
        ];
        replaceTerrainLayer(bounds);
        map.setTerrain({ source: "terrain", exaggeration: 1.25 });
        await waitForMapIdle(5000);
        await new Promise<void>((resolve) =>
            requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
        );
        const activeId = activeTrail !== null ? trails[activeTrail]?.id : null;
        for (let attempt = 0; attempt < 3; attempt += 1) {
            const ready = await sandboxTerrain?.show(
                bounds,
                activeId ? gpxDataMap[activeId] : undefined,
                activeId ?? undefined,
            );
            if (ready) {
                return;
            }
            await waitForMapIdle(2500);
        }
    }

    async function changeSandboxStyle(style: string) {
        if (!layerManager || !baseMapStyles[style]) {
            return;
        }

        sandboxStyleRefreshing = true;
        try {
            activeMapStyle = style;
            layerManager.update({
                ...layerManager.state,
                base: style,
            });
            await waitForStyleData(5000);
            await refreshSandboxTexture();
        } finally {
            sandboxStyleRefreshing = false;
        }
    }

    function waitForStyleData(timeout: number) {
        const currentMap = map;
        if (!currentMap) {
            return Promise.resolve();
        }

        return new Promise<void>((resolve) => {
            let settled = false;
            const finish = () => {
                if (settled) {
                    return;
                }
                settled = true;
                currentMap.off("styledata", finish);
                resolve();
            };

            currentMap.once("styledata", finish);
            window.setTimeout(finish, timeout);
        });
    }

    function waitForMapIdle(timeout: number) {
        const currentMap = map;
        if (!currentMap || (currentMap.loaded() && currentMap.areTilesLoaded())) {
            return Promise.resolve();
        }

        return new Promise<void>((resolve) => {
            let settled = false;
            const finish = () => {
                if (settled) {
                    return;
                }
                settled = true;
                currentMap.off("idle", finish);
                resolve();
            };

            currentMap.on("idle", finish);
            window.setTimeout(finish, timeout);
        });
    }

    function replaceTerrainLayer(bounds?: SandboxBounds) {
        if (!map || !siteMap?.terrain?.terrain) {
            return;
        }

        map.setTerrain(null);
        layerManager.removeLayer("terrain");
        layerManager.addLayer(
            "terrain",
            new TerrainLayer(
                siteMap.terrain.terrain,
                siteMap?.terrain?.hillshading,
                bounds,
            ),
        );
    }

    function getSandboxBounds(): M.LngLatBounds | null {
        const bounds = getBounds();
        if (bounds.isEmpty()) {
            return null;
        }

        const padded = padSandboxBounds([
            bounds.getWest(),
            bounds.getSouth(),
            bounds.getEast(),
            bounds.getNorth(),
        ]);
        return new M.LngLatBounds(padded);
    }

    export function refreshElevationProfile() {
        const activeId = activeTrail !== null ? trails[activeTrail]?.id : null;
        if (activeId && gpxDataMap[activeId]) {
            epc?.setData(gpxDataMap[activeId]!, waypoints);
        }
    }

    $effect(() => {
        void autoShowElevation;
        untrack(syncElevationProfileVisibility);
    });

    function syncElevationProfileVisibility() {
        if (
            showElevation &&
            Object.keys(gpxDataMap).length &&
            activeTrail !== null &&
            (elevationProfileVisibilityPreference ?? autoShowElevation)
        ) {
            epc?.showProfile();
        } else {
            epc?.hideProfile();
        }
    }

    function getBounds() {
        let minX = Infinity,
            minY = Infinity,
            maxX = -Infinity,
            maxY = -Infinity;

        for (const [xMin, yMin, xMax, yMax] of Object.values(gpxDataMap)
            .filter((d) => d.bbox !== undefined)
            .map((d) => d.bbox!)) {
            minX = Math.min(minX, xMin);
            minY = Math.min(minY, yMin);
            maxX = Math.max(maxX, xMax);
            maxY = Math.max(maxY, yMax);
        }

        if (
            minX < Infinity &&
            minY < Infinity &&
            maxX > -Infinity &&
            maxY > -Infinity
        ) {
            return new M.LngLatBounds([minX, minY, maxX, maxY]);
        } else {
            return new M.LngLatBounds([0, 0, 0, 0]);
        }
    }

    export function fitToBounds(bounds?: M.LngLatBoundsLike) {
        const activeId = activeTrail !== null ? trails[activeTrail]?.id : null;
        const boundsToFit =
            bounds ??
            (activeId && gpxDataMap[activeId]
                ? (gpxDataMap[activeId].bbox as M.LngLatBoundsLike)
                : getBounds());

        if (!boundsToFit || !map) {
            return;
        }

        map!.fitBounds(boundsToFit, {
            animate: fitBounds == "animate",
            padding: {
                top: 16,
                left: 16,
                right: 16,
                bottom:
                    16 +
                    (epc?.isProfileShown && !elevationProfileContainer
                        ? map!.getContainer().clientHeight * 0.3
                        : 0),
            },
        });
    }

    function flyToBounds() {
        fitToBounds();
    }

    function removeTrailLayer(id: string) {
        removeStartEndMarkers(id);
        layerManager.removeLayer(id);
    }

    function addTrailLayer(
        trail: Trail,
        id: string,
        index: number,
        geojson: GeoJSON.FeatureCollection | null | undefined,
    ) {
        if (!geojson || !map) {
            return;
        }
        if (presentation) {
            layerManager.addLayer(id, { spec: {
                version: 8,
                sources: { [id]: { type: "geojson", data: geojson, tolerance: 0.15 } },
                layers: presentation.layers,
            } });
            return;
        }
        removeStartEndMarkers(id);
        const trailLayer = new TrailLayer(
            id,
            geojson,
            trailColors[
                clusterTrails
                    ? hashStringToIndex(id ?? "", trailColors.length)
                    : index % trailColors.length
            ],
            {
                listeners: {
                    onEnter: (e) =>
                        highlightTrail(id, trails[activeTrail ?? -1]?.id == id),

                    onLeave: (e) => unHighlightTrail(id),
                    onMouseUp: (e) => {
                        activeTrail = trails.findIndex((t) => t.id == trail.id);
                    },
                    onMouseMove: moveCrosshairToCursorPosition,
                    onMouseDown: (e) => handleDragStart(e, id),
                },
            },
        );

        layerManager.addLayer(id, trailLayer);

        if (!drawing && !clusterTrails) {
            addStartEndMarkers(trail, id, geojson);
        }
    }

    let clusterLayerRequest = 0;
    async function addClusterLayer(geojson: FeatureCollection) {
        if (!geojson || !map || !map.style) {
            return;
        }
        const request = ++clusterLayerRequest;
        const target = map, style = map.style;
        const markers = withTrailheadIcons(geojson, page.data.subcategories);
        await ensureTrailheadImages(target, markers);
        if (request !== clusterLayerRequest || map !== target || map.style !== style || !clusterTrails) return;
        layerManager.addLayer(
            "clusters",
            new ClusterLayer(target, markers, {
                "unclustered-point": {
                    onEnter: (e) => {
                        if (!window.matchMedia("(hover: hover)").matches) return;
                        if (map) map.getCanvas().style.cursor = "pointer";
                        const id = (e as any).features[0].properties.id;
                        const trail = trails.find((t) => t.id === id);
                        if (!hasTrailDetails(trail)) return;
                        highlightCluster(trail, e.lngLat);
                    },
                    onLeave: () => {
                        if (map) map.getCanvas().style.cursor = "";
                        if (!showClusterPopups) unHighlightCluster();
                    },
                },
            }),
        );
    }

    let previewLayerRequest = 0;
    async function addPreviewLayer(geojson: FeatureCollection) {
        if (!geojson || !map || !map.style) {
            return;
        }
        const request = ++previewLayerRequest;
        const target = map, style = map.style;
        const showStartMarker = siteMap?.showTrailStartMarker ?? false;
        const lines = withTrailheadIcons(geojson, page.data.subcategories);
        if (showStartMarker) await ensureTrailheadImages(target, lines);
        if (request !== previewLayerRequest || map !== target || map.style !== style || !clusterTrails) return;
        const listener = {
            onEnter: (e: M.MapMouseEvent) => {
                if (!window.matchMedia("(hover: hover)").matches) return;
                if (map) map.getCanvas().style.cursor = "pointer";
                const trail = trails.find((t) => t.id === (e as any).features[0].properties.trail);
                if (!hasTrailDetails(trail)) return;
                highlightCluster(trail, e.lngLat);
            },
            onLeave: () => {
                if (map) map.getCanvas().style.cursor = "";
                if (!showClusterPopups) unHighlightCluster();
            },
        };
        layerManager.addLayer(
            "preview",
            new PreviewLayer(target, lines, {
                showStartMarker,
                listeners: { preview: listener, "preview-start-points": listener },
            }),
        );
    }

    function moveCrosshairToCursorPosition(e: M.MapMouseEvent) {
        epc?.moveCrosshair(e.lngLat.lat, e.lngLat.lng);
        moveElevationMarkerToCursorPosition(e);
    }

    function moveElevationMarkerToCursorPosition(e: M.MapMouseEvent) {
        elevationMarker.setLngLat(e.lngLat);
    }

    function handleDragStart(e: M.MapMouseEvent, id: string) {
        if (
            !drawing ||
            (e.originalEvent.target as HTMLElement | null)?.classList.contains(
                "route-anchor",
            )
        ) {
            return;
        }
        e.preventDefault();

        const features = map?.queryRenderedFeatures(e.point, {
            layers: [id],
        });
        const segmentId = features?.at(0)?.properties.segmentId;
        if (segmentId !== null) {
            draggingSegment = segmentId;
        }

        map?.on("mousemove", moveElevationMarkerToCursorPosition);
        map?.once("mouseup", (e2) => handleDragEnd(e2, e));
    }

    function handleDragEnd(end: M.MapMouseEvent, start: M.MapMouseEvent) {
        map?.off("mousemove", moveElevationMarkerToCursorPosition);
        epc?.hideCrosshair();
        const distanceDragged = Math.sqrt(
            Math.pow(end.originalEvent.x - start.originalEvent.x, 2) +
                Math.pow(end.originalEvent.y - start.originalEvent.y, 2),
        );
        if (distanceDragged < 0.5) {
            onsegmentclick?.({ segment: draggingSegment!, event: end });
        } else {
            onsegmentdragend?.({ segment: draggingSegment!, event: end });
        }
        draggingSegment = null;
    }

    function addCaretLayer(geojson: GeoJSON) {
        if (!map) {
            return;
        }
        if (map.getLayer("direction-carets")) {
            removeCaretLayer();
        }
        layerManager.addLayer(
            "direction-carets",
            new CaretLayer({ type: "geojson", data: geojson }),
        );
    }

    function removeCaretLayer() {
        layerManager?.removeLayer("direction-carets");
    }

    export function highlightTrail(
        id: string,
        showElevationMarker: boolean = false,
    ) {
        if (!id) {
            return;
        }
        if (showElevationMarker) {
            elevationMarker.setOpacity("1");
        }
        map?.setPaintProperty(id, "line-width", 7);
        if (map?.getLayer(id)) {
            hoveringTrail = true;
        }
        // map?.setPaintProperty(id, "line-color", "#2766e3");
    }

    export function unHighlightTrail(id: string | undefined) {
        if (!id || draggingSegment !== null) {
            return;
        }
        elevationMarker.setOpacity("0");
        epc?.hideCrosshair();
        hoveringTrail = false;
        if (map?.getLayer(id)) {
            map?.setPaintProperty(id, "line-width", 5);
        }
        // map?.setPaintProperty(id, "line-color", "#648ad5");
    }

    function hasTrailDetails(trail: Trail | undefined): trail is Trail {
        return Boolean(trail?.name?.trim());
    }

    export async function highlightCluster(
        trail: Trail,
        lnglat?: M.LngLatLike,
    ) {
        if (!map || !map.style || !hasTrailDetails(trail)) {
            return;
        }
        // Re-entering the same thin preview line keeps its popup at the opening position.
        if (showClusterPopups && clusterPopup?.isOpen() && clusterPopupTrail === trail.id) return;
        clusterPopup?.remove();
        clusterHighlight?.remove();
        if (!lnglat && (!Number.isFinite(trail.lon) || !Number.isFinite(trail.lat))) return;
        const position = lnglat ?? [trail.lon!, trail.lat!] as M.LngLatLike;
        if (!showClusterPopups) {
            const element = document.createElement("div");
            element.className = "trail-hover-marker";
            element.style.cssText = "width:20px;height:20px;border:3px solid white;border-radius:50%;box-shadow:0 0 0 3px #3549bb;pointer-events:none";
            clusterHighlight = new M.Marker({ element }).setLngLat(position).addTo(map);
            return;
        }
        clusterPopup = createPopupFromTrail(trail);
        clusterPopupTrail = trail.id;
        clusterPopup.setLngLat(position).addTo(map);
        clusterPopup.on("close", () => {
            unHighlightCluster(false);
        });
        map.on("mousemove", unHighlightClusterDistanceNotifier);
    }

    function unHighlightClusterDistanceNotifier(e: M.MapMouseEvent) {
        if (!clusterPopup || !map) {
            return;
        }
        const trailLayers = ["unclustered-point", "preview", "preview-start-points"].filter((id) => map!.getLayer(id));
        const onTrail = map.queryRenderedFeatures(e.point, { layers: trailLayers })
            .some((feature) => (feature.properties.trail ?? feature.properties.id) === clusterPopupTrail);
        if (
            !onTrail &&
            map.project(clusterPopup.getLngLat()).dist(map.project(e.lngLat)) >
            60
        ) {
            clusterPopup.remove();
            map.off("mousemove", unHighlightClusterDistanceNotifier);
        }
    }

    export async function unHighlightCluster(closePopup: boolean = true) {
        if (!map || !map.style) {
            return;
        }
        layerManager.removeLayer("cluster-highlight");
        clusterHighlight?.remove();
        if (closePopup) {
            clusterPopup?.remove();
        }
    }

    function adjustTrailFocus(activeTrail: number | null) {
        if (activeTrail !== null && trails[activeTrail] !== undefined) {
            if (
                !drawing &&
                fitBounds !== "off" &&
                Object.values(gpxDataMap).some((d) => d.bbox !== undefined)
            ) {
                untrack(() => focusTrail(trails[activeTrail]));
            }
        } else if (activeTrail === null && trails.length) {
            untrack(() => unFocusTrail());
        }
    }

    function focusTrail(trail: Trail) {
        activeTrail = trails.findIndex((t) => t.id == trail.id);
        if (activeTrail < 0) {
            activeTrail = null;
            return;
        }
        onselect?.(trail);

        try {
            refreshElevationProfile();
            syncElevationProfileVisibility();
            syncWaypointMarkers();
            if (trail.id && gpxDataMap[trail.id]) {
                addCaretLayer(gpxDataMap[trail.id]);
            }
            flyToBounds();
        } catch (e) {
            console.warn(e);
        }
    }

    function unFocusTrail(trail?: Trail) {
        if (trail) {
            onunselect?.(trail);
            unHighlightTrail(trail.id!);
        }

        activeTrail = null;
        flyToBounds();

        if (showElevation) {
            epc?.hideProfile();
        }
        hideWaypoints();
        removeCaretLayer();
    }

    function startDrawing() {
        if (!map) {
            return;
        }
        activeTrail ??= 0;
        map.getCanvas().style.cursor = "crosshair";
        if (trails[activeTrail]) {
            removeStartEndMarkers(trails[activeTrail].id);
        }

        if (autoGeolocateOnDrawing) {
            geolocate();
        }
    }

    function stopDrawing() {
        if (!map) {
            return;
        }
        syncWaypointMarkers();
        map.getCanvas().style.cursor = "inherit";

        if (activeTrail !== null && trails[activeTrail] && !clusterTrails) {
            const activeId = trails[activeTrail].id;
            addStartEndMarkers(
                trails[activeTrail],
                activeId,
                activeId ? gpxDataMap[activeId] : null,
            );
        }
    }

    function addStartEndMarkers(
        trail: Trail,
        id: string | undefined,
        geojson: GeoJSON | null | undefined,
    ) {
        const layer = trailLayer(id);
        if (!map || !trail || !layer) {
            return;
        }

        removeStartEndMarkers(id);

        const startMarker = new FontawesomeMarker(
            { icon: "fa fa-bullseye" },
            {},
        );
        layer.markers.start = startMarker;

        if (!geojson) {
            if (trail.lon && trail.lat) {
                startMarker.setLngLat([trail.lon, trail.lat]).addTo(map);
            }
            return;
        }

        const startEndPoint = findStartAndEndPoints(geojson);

        if (!startEndPoint.length) {
            return;
        }

        const endMarker = new FontawesomeMarker(
            { icon: "fa fa-flag-checkered" },
            {},
        );
        layer.markers.end = endMarker;

        startMarker.setLngLat(startEndPoint[0] as M.LngLatLike);
        endMarker.setLngLat(
            startEndPoint[startEndPoint.length - 1] as M.LngLatLike,
        );

        if (showInfoPopup) {
            const popup = createPopupFromTrail(trail);
            startMarker.setPopup(popup);
            endMarker.setPopup(popup);
        }

        startMarker.addTo(map);
        if (!clusterTrails) {
            endMarker.addTo(map);
        }
    }

    function removeStartEndMarkers(id: string | undefined) {
        const layer = trailLayer(id);
        if (!layer) {
            return;
        }
        layer.markers.start?.remove();
        layer.markers.end?.remove();
        delete layer.markers.start;
        delete layer.markers.end;
    }

    function trailLayer(id: string | undefined): TrailLayer | undefined {
        if (!id || !layerManager) {
            return undefined;
        }
        const layer = layerManager.layers[id];
        return layer instanceof TrailLayer ? layer : undefined;
    }

    function showWaypoints() {
        if (!map) {
            return;
        }

        hideWaypoints();
        for (const waypoint of waypoints) {
            if (!markers.find((m) => m._element.id == waypoint.id)) {
                const marker = createMarkerFromWaypoint(
                    waypoint,
                    onmarkerdragend,
                );
                marker.addTo(map);
                markers.push(marker);
            }
        }
        markers = markers.filter((marker) => {
            if (!waypoints.find((w) => w.id == marker._element.id)) {
                marker.remove();
                return false;
            }
            return true;
        });
    }

    function syncWaypointMarkers() {
        if (displayWaypoints && !presentation) {
            showWaypoints();
        } else {
            hideWaypoints();
        }
    }

    function hideWaypoints() {
        if (!map) {
            return;
        }
        for (const m of markers) {
            m.remove();
        }
        markers = [];
    }

    function toggleEpcTheme() {
        // The print palette is fixed when the control is created.
        if (printElevationProfile) return;

        if ($theme == "dark") {
            epc?.toggleTheme({
                profileBackgroundColor: "#191b24",
                elevationGridColor: "#ddd2",
                labelColor: "#ddd8",
                crosshairColor: "#fff5",
                tooltipBackgroundColor: "#242734",
                tooltipTextColor: "#fff",
            });
        } else {
            epc?.toggleTheme({
                profileBackgroundColor: "#242734",
                elevationGridColor: "#0002",
                labelColor: "#0009",
                crosshairColor: "#0005",
                tooltipBackgroundColor: "#fff",
                tooltipTextColor: "#000",
            });
        }
    }

    let geolocateControl: M.GeolocateControl;

    onMount(async () => {
        const initialState = {
            lng: DEFAULT_MAP_CENTER[0],
            lat: DEFAULT_MAP_CENTER[1],
            zoom: DEFAULT_MAP_ZOOM,
        };
        const ElevationProfileControl = showElevation
            ? (await import("#lib/vendor/maplibre-elevation-profile/elevationprofile-control.ts")).ElevationProfileControl
            : null;

        if (!mapContainer) {
            return;
        }

        const finalMapOptions: M.MapOptions = {
            ...{
                container: mapContainer,
                center: [initialState.lng, initialState.lat],
                zoom: initialState.zoom,
            },
            ...mapOptions,
            locale: { ...mapControlLocale($_), ...mapOptions?.locale },
        };
        try {
            map = new M.Map(finalMapOptions);
        } catch (error) {
            if (!onmaperror) throw error;
            onmaperror();
            return;
        }
        map.on("error", () => onmaperror?.());
        map.on("webglcontextlost", () => onmaperror?.());
        onmapcreated?.(map);

        layerManager = new LayerManager(map, {
            overpassActionFactory: buildPoiAnchorAction,
            styles: baseMapStyles,
            base: presentation?.base?.name ?? siteMap?.base,
            // The viewer-only style must not replace the user's map/editor preference.
            stateKey: presentation?.base ? "map-state:viewer" : undefined,
        });
        activeMapStyle = layerManager.state.base;

        elevationMarker = new FontawesomeMarker(
            {
                id: "elevation-marker",
                icon: "fa-regular fa-circle",
                fontSize: "xs",
                width: 4,
                backgroundColor: "bg-primary",
                fontColor: "white",
            },
            {},
        );
        elevationMarker.setLngLat([0, 0]).addTo(map);
        elevationMarker.setOpacity("0");

        let img = new Image(20, 20);
        img.onload = () => map!.addImage("direction-caret", img);
        img.src = directionCaret;

        const switcherControl = new StyleSwitcherControl({
            styles: baseMapStyles,
            onchange: async (state) => {
                activeMapStyle = state.base;
                layerManager.update(JSON.parse(JSON.stringify(state)));
                await refreshSandboxTexture();
            },
            state: JSON.parse(JSON.stringify(layerManager.state)),
        });

        map.addControl(
            new M.NavigationControl({ visualizePitch: showTerrain }),
        );
        scale = { control: new M.ScaleControl({ maxWidth: 120, unit: page.data.settings?.unit ?? "metric" }), position: scalePosition };
        map.addControl(scale.control, scalePosition);

        geolocateControl = new M.GeolocateControl({
            positionOptions: {
                enableHighAccuracy: true,
            },
            fitBoundsOptions: {
                animate: fitBounds == "animate",
            },
            trackUserLocation: true,
        });
        map.addControl(geolocateControl);

        if (showStyleSwitcher) {
            map.addControl(switcherControl);
            switcherControl.getContainer()?.classList.add("sandbox-style-switcher");
        }

        if (ElevationProfileControl) {
            epc = new ElevationProfileControl({
                visible: false,
                ...(printElevationProfile
                    ? {
                          profileFillFollowsLine: true,
                          profileLineHighContrast: true,
                          labelColor: "#000c",
                          elevationGridColor: "#0002",
                          crosshairColor: "#0005",
                          tooltipBackgroundColor: "#fff",
                          tooltipTextColor: "#000",
                      }
                    : {
                          profileBackgroundColor:
                              $theme == "light" ? "#242734" : "#191b24",
                          tooltipBackgroundColor:
                              $theme == "light" ? "#fff" : "#242734",
                          tooltipTextColor: $theme == "light" ? "#000" : "#fff",
                      }),
                backgroundColor: "bg-menu-background/90",
                unit: page.data.settings?.unit ?? "metric",
                profileLineWidth: 3,
                displayDistanceGrid: true,
                displayWaypointMarkers: showElevationWaypointMarkers,
                tooltipDisplayDPlus: false,
                zoom: false,
                container: elevationProfileContainer,
                onEnter: () => {
                    elevationMarker.setOpacity("1");
                },
                onLeave: () => {
                    elevationMarker.setOpacity("0");
                },
                onToggle: (visible) => {
                    elevationProfileVisibilityPreference = visible;
                },
                onMove: (data) => {
                    if (!hoveringTrail) {
                        elevationMarker.setLngLat(
                            data.position as M.LngLatLike,
                        );
                    }
                },
            });
            toggleEpcTheme();
            map.addControl(epc);
            epc.getContainer()?.style.setProperty("z-index", "2");
        }

        if (showFullscreen) {
            map.addControl(
                new FullscreenControl(() => {
                    onfullscreen?.();
                }),
                "bottom-right",
            );
        }

        if (showTerrain && siteMap?.terrain?.terrain) {
            map!.addControl(
                new M.TerrainControl({
                    source: "terrain",
                }),
            );
        }

        if (showSandboxControl && showTerrain) {
            sandboxControl = new SandboxControl(
                toggleSandboxMode,
                Boolean(siteMap?.terrain?.terrain),
            );
            map.addControl(sandboxControl, "top-right");
        }

        map.on("styledata", (e) => {
            if (showTerrain && siteMap?.terrain?.terrain) {
                const sandboxBounds = sandboxMode
                    ? getSandboxBounds()
                    : null;
                layerManager.addLayer(
                    "terrain",
                    new TerrainLayer(
                        siteMap.terrain.terrain,
                        siteMap?.terrain?.hillshading,
                        sandboxBounds
                            ? [
                                  sandboxBounds.getWest(),
                                  sandboxBounds.getSouth(),
                                  sandboxBounds.getEast(),
                                  sandboxBounds.getNorth(),
                              ]
                            : undefined,
                    ),
                );
                syncHillshadingVisibility();
            }
        });

        map.on("style.load", () => {
            if (mapLoaded && clusterTrails) {
                void addClusterLayer(clusterData);
                void addPreviewLayer(previewData);
            }
        });

        map.on("render", () => {
            syncHillshadingVisibility();
        });

        map.on("moveend", (e) => {
            onmoveend?.(e.target);
        });

        map.on("zoom", (e) => {
            onzoom?.(e.target);
        });

        map.on("click", (e) => {
            if (hoveringTrail && drawing) {
                return;
            }
            onclick?.(e);
        });

        // Touch screens cannot hover, so a tap opens the trail popup without flying in.
        map.on("click", ["unclustered-point", "preview", "preview-start-points"], (e) => {
            if (window.matchMedia("(hover: hover)").matches) return;
            const properties = e.features?.[0]?.properties;
            const trail = trails.find((t) => t.id === (properties?.trail ?? properties?.id));
            if (hasTrailDetails(trail)) highlightCluster(trail, e.lngLat);
        });

        map.on("contextmenu", (e) => {
            oncontextmenu?.(e);
        });

        map.on("load", () => {
            layerManager.init();
            initMap(true);
            oninit?.(map!);
            mapLoaded = true;
        });

        syncWaypointMarkers();
    });

    function geolocate() {
        if (!page.data.settings?.behavior) return;

        if (page.data.settings.behavior.allowAutoGeolocate === true) {
            if (geolocateControl._watchState === "OFF") {
                geolocateControl.options.trackUserLocation = true;
                geolocateControl.trigger();
            }
        }
    }

    onDestroy(() => {
        sandboxMode = false;
        sandboxTerrain?.hide();
        ++clusterLayerRequest;
        ++previewLayerRequest;
        clusterHighlight?.remove();
        map?.remove();
    });

    let shortcutHiddenTrail: { id: string; hadCarets: boolean } | undefined;

    $effect(() => {
        if (shortcutsPaused) {
            // Restore a trail already hidden by m before the capture frame.
            untrack(restoreShortcutTrail);
        }
    });

    function restoreShortcutTrail() {
        const hidden = shortcutHiddenTrail;
        shortcutHiddenTrail = undefined;
        const trail = trails.length === 1 ? trails[0] : undefined;
        if (!hidden || !map || trail?.id !== hidden.id) {
            return;
        }
        const data = gpxDataMap[hidden.id];
        if (!data) {
            return;
        }
        if (!map.getLayer(hidden.id)) {
            addTrailLayer(trail, hidden.id, 0, data);
        }
        if (hidden.hadCarets && !map.getLayer("direction-carets")) {
            addCaretLayer(data);
        }
    }

    function isInputField(target: EventTarget | null) {
        return target instanceof HTMLElement && (
            target.tagName === "INPUT" ||
            target.tagName === "TEXTAREA" ||
            target.isContentEditable
        );
    }

    function handleKeydown(e: KeyboardEvent) {
        if (shortcutsPaused || e.key !== "m" || isInputField(e.target)) {
            return;
        }

        const trailId = trails.length === 1 ? trails[0].id : undefined;
        if (trailId && trailLayer(trailId)) {
            shortcutHiddenTrail = { id: trailId, hadCarets: !!layerManager.layers["direction-carets"] };
            removeCaretLayer();
            removeTrailLayer(trailId);
        }
    }

    function handleKeyup(e: KeyboardEvent) {
        if (shortcutsPaused || isInputField(e.target)) {
            return;
        }

        if (e.key === "m") {
            restoreShortcutTrail();
        } else if (e.key === "p" && showElevation) {
            epc?.toggleProfile();
        }
    }

    function hashStringToIndex(str: string, max: number) {
        let hash = 0;
        for (let i = 0; i < str.length; i++) {
            hash = (hash << 5) - hash + str.charCodeAt(i);
            hash |= 0;
        }
        return Math.abs(hash) % max;
    }
</script>

<svelte:window on:keydown={handleKeydown} on:keyup={handleKeyup} />
<div id="map-frame" class:sandbox-active={sandboxMode}>
    {#if showSandboxControl && showTerrain && siteMap?.terrain?.terrain}
        <div class="map-view-tabs" role="tablist" aria-label={$_("map-view")}>
            <button
                type="button"
                class:active={mapView === "map"}
                role="tab"
                aria-selected={mapView === "map"}
                onclick={() => selectMapView("map")}
            >
                {$_("map")}
            </button>
            <button
                type="button"
                class:active={mapView === "sandbox"}
                role="tab"
                aria-selected={mapView === "sandbox"}
                onclick={() => selectMapView("sandbox")}
            >
                {$_("sandbox")}
            </button>
        </div>
    {/if}
    <div id="map" bind:this={mapContainer}></div>
    {#if showSandboxControl && showTerrain}
        <SandboxTerrainThree
            bind:this={sandboxTerrain}
            {map}
            theme={$theme}
            {waypoints}
            showWaypoints={displayWaypoints}
            styles={baseMapStyles}
            selectedStyle={activeMapStyle}
            onstylechange={changeSandboxStyle}
            onerror={handleSandboxError}
        ></SandboxTerrainThree>
    {/if}
</div>

<style lang="postcss">
    @reference "tailwindcss";
    @reference "../../../css/app.css";

    #map-frame,
    #map {
        width: 100%;
        height: 100%;
    }

    #map-frame {
        position: relative;
        overflow: hidden;
    }

    #map-frame.sandbox-active :global(.maplibregl-ctrl-top-right),
    #map-frame.sandbox-active :global(.maplibregl-ctrl-top-left),
    #map-frame.sandbox-active :global(.maplibregl-ctrl-bottom-right),
    #map-frame.sandbox-active :global(.maplibregl-ctrl-bottom-left) {
        visibility: hidden;
        pointer-events: none;
    }

    #map-frame.sandbox-active :global(.sandbox-style-switcher) {
        position: absolute;
        top: 132px;
        right: 12px;
        visibility: visible;
        pointer-events: auto;
    }

    .map-view-tabs {
        position: absolute;
        top: 12px;
        left: 50%;
        z-index: 4;
        display: flex;
        transform: translateX(-50%);
        overflow: hidden;
        border: 1px solid rgb(0 0 0 / 0.14);
        border-radius: 6px;
        background: rgb(255 255 255 / 0.94);
        box-shadow: 0 2px 8px rgb(0 0 0 / 0.18);
        backdrop-filter: blur(6px);
    }

    .map-view-tabs button {
        min-width: 64px;
        padding: 6px 14px;
        border: 0;
        background: transparent;
        color: #374151;
        font-size: 13px;
        line-height: 1.2;
        cursor: pointer;
    }

    .map-view-tabs button + button {
        border-left: 1px solid rgb(0 0 0 / 0.1);
    }

    .map-view-tabs button.active {
        background: #3549bb;
        color: white;
    }

    .map-view-tabs button:focus-visible {
        outline: 2px solid #3549bb;
        outline-offset: -2px;
    }

    :global(.dark) .map-view-tabs {
        border-color: rgb(255 255 255 / 0.16);
        background: rgb(31 35 45 / 0.94);
    }

    :global(.dark) .map-view-tabs button {
        color: #e5e7eb;
    }

    :global(.maplibregl-popup-content) {
        @apply bg-background rounded-md shadow-xl p-0 overflow-hidden pr-5;
    }

    :global(.maplibregl-popup-close-button) {
        top: 4px;
        right: 4px;
        line-height: 0;
        padding-bottom: 2.5px;
        @apply bg-menu-item-background-focus w-3 aspect-square rounded-full;
    }

    :global(.maplibregl-ctrl button.active) {
        @apply bg-menu-item-background-focus text-primary;
    }

    :global(
            .maplibregl-user-location-accuracy-circle,
            .maplibregl-user-location-dot
        ) {
        pointer-events: none;
    }
</style>
