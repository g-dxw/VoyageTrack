<script lang="ts">
    import { _ } from "svelte-i18n";
    import { tick, untrack } from "svelte";
    import { page } from "$app/state";
    import { LngLatBounds, type Map, type MapMouseEvent } from "maplibre-gl";
    import Crosshair from "@lucide/svelte/icons/crosshair";
    import Scan from "@lucide/svelte/icons/scan";
    import MapPinPlus from "@lucide/svelte/icons/map-pin-plus";
    import { Button } from "#lib/components/ui/button/index.ts";
    import MapWithElevationMaplibre from "#lib/components/trail/map_with_elevation_maplibre.svelte";
    import { hasElevation, mapPreviewTrail } from "#lib/components/publishing/map_preview.ts";
    import { isLoadedMapTile } from "#lib/components/publishing/map_readiness.ts";
    import { formatDistance, formatElevation } from "#lib/util/format_util.ts";
    import type GPX from "#lib/models/gpx/gpx.ts";
    import type { RouteStage } from "./route_stage.svelte";
    import { located, nearest, type Location, type MeasuredRoute, type WaypointRow, type Vertex } from "./route_geometry";
    import MapPin from "./map_pin.svelte";

    let {
        gpx,
        route,
        stage,
        rows = [],
        selectedId = "",
        picking = false,
        disabled = false,
        onselect,
        onpick,
        onmove,
        oncancel,
    }: {
        gpx?: GPX | null;
        route: MeasuredRoute;
        stage?: RouteStage;
        rows?: WaypointRow[];
        selectedId?: string;
        picking?: boolean;
        disabled?: boolean;
        onselect?: (id: string) => void;
        onpick?: (location: Location) => void;
        onmove?: (id: string, location: Location) => void;
        oncancel?: () => void;
    } = $props();
    let map = $state.raw<Map>();
    let candidate = $state<Location>();
    let tileWarning = $state(false);
    let attempt = $state(0);
    let compact = $state(false);
    const location = $derived(page.data.siteSettings?.map.location);
    const activeRoute = $derived(stage?.route ?? route);
    const activeGPX = $derived(stage?.gpx ?? gpx);
    const trails = $derived(activeGPX && activeRoute.length ? [mapPreviewTrail(activeGPX)] : []);
    const showElevation = $derived(!!activeGPX && hasElevation(activeGPX));
    const projected = $derived(candidate && nearest(route, candidate));
    // An imported track can contain tens of thousands of samples. Show sparse handles;
    // clicking any segment inserts a draggable handle at that exact position.
    const handles = $derived.by(() => {
        if (!stage) return [];
        const stride = Math.max(1, Math.ceil(stage.lines.reduce((n, line) => n + line.length, 0) / 36));
        const handles: (Vertex & { position: Location; selected: boolean })[] = [];
        for (const [line, points] of stage.lines.entries()) {
            for (const [index, point] of points.entries()) {
                const selected = stage.selected?.line === line && stage.selected.index === index;
                if (selected || index % stride === 0 || index === points.length - 1)
                    handles.push({ line, index, position: point.$ as Location, selected });
            }
        }
        return handles;
    });

    export function fit() {
        if (!map || !activeRoute.length) return;
        const bounds = new LngLatBounds();
        for (const line of activeRoute.lines) for (const point of line) bounds.extend([point.$.lon!, point.$.lat!]);
        const padding = Math.min(52, Math.max(22, Math.floor(map.getContainer().clientHeight * 0.11)));
        map.fitBounds(bounds, {
            padding: {
                left: padding,
                right: padding + 20,
                top: padding,
                bottom: padding + (showElevation && !compact ? Math.round(map.getContainer().clientHeight * 0.27) : 24),
            },
            animate: false,
            maxZoom: 17,
        });
    }
    export function focusPoint(point: Partial<Location>) {
        if (!map || !located(point)) return;
        map.easeTo({ center: [point.lon, point.lat], offset: [0, -map.getContainer().clientHeight * 0.1], duration: 280 });
    }
    $effect(() => {
        if (!map) return;
        const target = map;
        let received = false;
        tileWarning = false;
        const timer = setTimeout(() => {
            if (!received) tileWarning = true;
        }, 11000);
        let width = -1,
            height = -1;
        const observer = new ResizeObserver(([{ contentRect }]) => {
            if (contentRect.width === width && contentRect.height === height) return;
            width = contentRect.width;
            height = contentRect.height;
            compact = height < 380;
            target.resize();
            if (stage) return;
            const point = rows.find((row) => row.block.id === selectedId)?.block.point;
            if (point && located(point)) focusPoint(point);
            else if (!picking) fit();
        });
        observer.observe(target.getContainer());
        const sub = target.on("sourcedata", (event) => {
            if (isLoadedMapTile(event)) {
                received = true;
                tileWarning = false;
            }
        });
        return () => {
            clearTimeout(timer);
            observer.disconnect();
            sub.unsubscribe();
        };
    });
    $effect(() => {
        if (map && gpx)
            untrack(() => {
                void tick().then(fit);
            });
    });
    $effect(() => {
        if (stage || picking || disabled) candidate = undefined;
    });
    function chooseMarker(row: WaypointRow) {
        candidate = undefined;
        const point = row.block.point;
        if (!map || !located(point)) return;
        if (picking) return onpick?.(point);
        const origin = map.project([point.lon, point.lat]);
        const close = rows.filter(
            ({ block }) =>
                !block.point.hidden &&
                located(block.point) &&
                map!.project([block.point.lon, block.point.lat]).dist(origin) < 24
        );
        // A second click cycles through pins at the exact same spot, even at maximum zoom.
        if (selectedId === row.block.id && close.length > 1) {
            const next = (close.findIndex((item) => item.block.id === selectedId) + 1) % close.length;
            onselect?.(close[next].block.id);
            return;
        }
        onselect?.(row.block.id);
        if (close.length > 1)
            map.easeTo({
                center: [point.lon, point.lat],
                zoom: Math.min(map.getMaxZoom(), Math.max(16, map.getZoom())),
                duration: 320,
            });
    }
    function place(position: Location) {
        if (disabled || !map) return;
        if (stage) {
            const hit = nearest(stage.route, position);
            if (hit && map.project([hit.lon, hit.lat]).dist(map.project([position.lon, position.lat])) < 10) {
                stage.insert({ lon: hit.lon, lat: hit.lat }, hit);
            } else stage.insert(position);
        } else if (picking) onpick?.(position);
        else candidate = position;
    }
    function mapClick(event: MapMouseEvent) {
        if (!(event.originalEvent.target instanceof HTMLCanvasElement)) return;
        const { lng, lat } = event.lngLat.wrap();
        place({ lon: lng, lat });
    }
    function center() {
        const pos = map?.getCenter().wrap();
        if (pos) place({ lon: pos.lng, lat: pos.lat });
    }
</script>

<svelte:window
    onkeydown={(event) => {
        if (event.key === "Escape") {
            candidate = undefined;
            if (picking) oncancel?.();
        }
    }}
/>
<div
    class="route-map relative isolate h-full min-h-0 w-full overflow-hidden bg-muted"
    class:hasRoute={!!activeRoute.length}
    class:compact
    class:crosshair={picking || !!stage}
    data-testid="route-canvas"
>
    {#key attempt}
        <MapWithElevationMaplibre
            {trails}
            activeTrail={0}
            displayWaypoints={false}
            fitBounds="off"
            showFullscreen={false}
            {showElevation}
            autoShowElevation={!compact}
            showElevationWaypointMarkers={false}
            showTerrain
            shortcutsPaused
            mapOptions={{
                attributionControl: { compact: false },
                ...(location ? { center: [location.lon, location.lat] as [number, number], zoom: 11 } : {}),
            }}
            onmapcreated={(created) => (map = created)}
            oninit={fit}
            onclick={mapClick}
        />
    {/key}
    {#if map}
        {#key map}
            {#if stage}
                {#each handles as handle (`${handle.line}-${handle.index}`)}
                    <MapPin
                        {map}
                        position={handle.position}
                        title={$_("composer-vertex")}
                        selected={handle.selected}
                        onclick={() => {
                            if (stage && !disabled) stage.selected = handle;
                        }}
                        onmove={!disabled ? (pos) => stage?.move(handle, pos) : undefined}
                    />
                {/each}
            {:else}
                {#each rows as row (row.block.id)}
                    {@const p = row.block.point}
                    {@const selected = selectedId === row.block.id}
                    {#if located(p) && (!p.hidden || selected)}
                        <MapPin
                            {map}
                            position={p}
                            title={`${row.number || "–"} · ${p.name || $_("composer-unnamed")}`}
                            number={row.number}
                            {selected}
                            ghost={p.hidden}
                            onclick={() => chooseMarker(row)}
                            onmove={!disabled && !picking && selected ? (pos) => onmove?.(row.block.id, pos) : undefined}
                        />
                    {/if}
                {/each}
                {#if candidate}
                    <MapPin
                        {map}
                        position={candidate}
                        title={$_("operations-add-point")}
                        selected
                        onclick={() => (candidate = undefined)}
                    />
                {/if}
            {/if}
        {/key}
    {/if}
    {#if activeRoute.length}
        <Button
            class="absolute left-3 top-3 z-10 bg-background shadow-sm"
            size="icon-lg"
            variant="outline"
            aria-label={$_("composer-fit")}
            title={$_("composer-fit")}
            onclick={fit}
        >
            <Scan />
        </Button>
    {/if}
    {#if picking || stage}
        <Crosshair
            aria-hidden="true"
            class="pointer-events-none absolute left-1/2 top-1/2 z-[4] size-6 -translate-x-1/2 -translate-y-1/2 text-primary drop-shadow-[0_0_2px_white]"
        />
        <div class="controls" role="status">
            <span class="hidden md:inline">{$_(stage ? "composer-add-vertex" : "composer-pick")}</span>
            <Button size="sm" {disabled} onclick={center}>{$_("composer-center")}</Button>
            {#if picking}<Button size="sm" variant="ghost" onclick={oncancel}>{$_("cancel")}</Button>{/if}
        </div>
    {:else if candidate}
        <div class="controls" role="group" aria-label={$_("composer-position")}>
            {#if projected}<span class="hidden tabular-nums md:inline">
                    {formatDistance(projected.distance)}{#if projected.elevation != null && projected.offset < 30}
                        · {formatElevation(projected.elevation)}{/if}
                </span>{/if}
            <Button
                size="sm"
                onclick={() => {
                    if (candidate) onpick?.(candidate);
                    candidate = undefined;
                }}
            >
                <MapPinPlus />{$_("composer-add-here")}
            </Button>
            <Button size="sm" variant="ghost" onclick={() => (candidate = undefined)}>{$_("cancel")}</Button>
        </div>
    {/if}
    {#if tileWarning}<div
            class="absolute left-2 bottom-9 z-10 flex max-w-[90%] gap-1 items-center rounded-lg bg-background/95 px-2 text-xs shadow"
            role="status"
        >
            {$_("composer-tiles")}<Button
                size="sm"
                variant="link"
                onclick={() => {
                    map = undefined;
                    attempt++;
                }}
            >
                {$_("publishing-retry")}
            </Button>
        </div>{/if}
</div>

<style>
    .hasRoute :global(.maplibregl-ctrl-top-left .maplibregl-ctrl-scale) {
        margin-left: 4rem;
        margin-top: 1rem;
    }
    .compact :global(.maplibregl-ctrl-scale) {
        display: none;
    }
    .route-map :global(.maplibregl-ctrl-bottom-right) {
        z-index: 4;
        max-width: 100%;
    }
    .route-map :global(.maplibregl-ctrl-attrib) {
        background: rgb(255 255 255 / .9);
        color: #333;
        font-size: 11px;
        line-height: 16px;
        overflow-wrap: anywhere;
    }
    .crosshair :global(.maplibregl-canvas) {
        cursor: crosshair !important;
    }
    .controls {
        position: absolute;
        top: 3.5rem;
        left: 50%;
        transform: translateX(-50%);
        z-index: 5;
        display: flex;
        align-items: center;
        gap: 0.5rem;
        color: var(--color-foreground);
        background: var(--color-background);
        white-space: nowrap;
        font-size: 0.8125rem;
        border-radius: 0.7rem;
        padding: 0.375rem 0.5rem;
        box-shadow: 0 3px 16px #10182024;
    }
    @media (min-width: 960px) {
        .controls {
            top: 0.75rem;
        }
    }
</style>
