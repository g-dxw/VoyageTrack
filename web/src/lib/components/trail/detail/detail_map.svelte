<script lang="ts">
    import { _ } from "svelte-i18n";
    import { untrack } from "svelte";
    import type { Map } from "maplibre-gl";
    import LocateFixed from "@lucide/svelte/icons/locate-fixed";
    import MapPin from "@lucide/svelte/icons/map-pin";
    import Maximize from "@lucide/svelte/icons/maximize";
    import Minimize from "@lucide/svelte/icons/minimize";
    import RotateCw from "@lucide/svelte/icons/rotate-cw";
    import ReadonlyMap from "#lib/components/publishing/readonly_map.svelte";
    import type { Trail } from "#lib/models/trail.ts";
    import type { Waypoint } from "#lib/models/waypoint.ts";
    import { theme } from "#lib/stores/theme_store.ts";
    import type { TrailPresentation } from "#lib/vendor/maplibre-layer-manager/trail-layer.ts";
    import CoverCredits from "../cover/cover_credits.svelte";
    import ElevationProfile from "../cover/elevation_profile.svelte";
    import { coverGeometry, type elevationProfile } from "../cover/geometry";
    import { coverBasemap, fitRoute, routeLayers } from "../cover/style";
    import type { CoverTrack, Sample } from "../cover/track";
    import "../cover/cover.css";
    import MapMarkers from "./map_markers.svelte";
    import type { DetailStop } from "./stops";

    let { trail, waypoints, track, profile, stops, selected, onselect, expanded = $bindable(false) }: {
        trail: Trail;
        waypoints?: Waypoint[];
        track: CoverTrack;
        profile: ReturnType<typeof elevationProfile>;
        stops: DetailStop[];
        selected: string;
        onselect: (id: string) => void;
        expanded?: boolean;
    } = $props();
    const hasPins = $derived(stops.some(stop => stop.number));
    let sample = $state.raw<Sample>();
    let showStops = $state(true);
    let panel: HTMLDivElement;
    let viewer: ReadonlyMap;
    let map = $state.raw<Map>();
    let width = $state(0), height = $state(0);
    const geometry = $derived(coverGeometry(track, true, width || 300, height || 400));
    const base = $derived(trail.public ? { name: 'TraceBloom', style: coverBasemap() } : undefined);
    const presentation: TrailPresentation = $derived({
        base, layers: routeLayers(trail.id!),
        data: { type: 'FeatureCollection', bbox: geometry.bounds,
            features: [{ type: 'Feature', properties: {}, geometry: geometry.route }] },
    });
    const expandLabel = $derived($_(expanded ? 'map-exit-fullscreen' : 'map-enter-fullscreen'));

    function fit() {
        if (map) fitRoute(map, geometry);
    }
    $effect(() => {
        const target = map, frame = geometry;
        if (!target) return;
        // Resize and fit dispatch synchronous move events, which update the pin overlay.
        untrack(() => { target.resize(); fitRoute(target, frame); });
    });
    $effect(() => {
        const target = map, value = $theme;
        if (!target) return;
        const sync = () => target.setGlobalStateProperty('theme', value);
        // During a pan the style can be waiting on tiles without another style.load.
        if (target.isStyleLoaded()) sync();
        else target.once('idle', sync);
        const listener = target.on('style.load', sync);
        return () => { listener.unsubscribe(); target.off('idle', sync); };
    });
    export function reveal() {
        viewer?.showMap();
        showStops = true;
        if (panel.getBoundingClientRect().top < 0) panel.scrollIntoView({ block: 'start' });
    }
</script>

<svelte:window onkeydown={event => {
    if (event.key !== 'Escape') return;
    if (expanded) expanded = false;
    else if (selected) onselect('');
}} />

<div class="route-cover interactive" bind:this={panel} class:expanded data-testid="detail-map">
    <div class="map-frame" bind:clientWidth={width} bind:clientHeight={height} data-testid="readonly-map">
        <ReadonlyMap bind:this={viewer} bind:map {presentation} trails={[trail]} {waypoints} showTerrain showSandboxControl
            showElevation={false} showFullscreen={false} mapOptions={{
                canvasContextAttributes: { preserveDrawingBuffer: true },
                cooperativeGestures: typeof window !== 'undefined' && window.matchMedia('(pointer: coarse)').matches,
                globalState: { theme: $theme },
            }}>
            {#snippet overlay(status, retry, sandbox)}
                {#if !sandbox}
                    {#if status !== 'ready'}
                        <svg class="outline-route" viewBox="0 0 {geometry.width} {geometry.height}" aria-hidden="true">
                            <path d={geometry.path} stroke="var(--cover-route)" stroke-width="3" vector-effect="non-scaling-stroke" stroke-linejoin="round" stroke-linecap="round" fill="none" />
                        </svg>
                        {#if trail.public}<CoverCredits />{/if}
                    {/if}
                    <div class="markers">
                        <MapMarkers map={status === 'ready' ? map : undefined} {fit} {geometry} {sample} stops={showStops ? stops : []} {selected} {onselect} />
                    </div>
                {/if}
                <div class="tools">
                    {#if status === 'error'}
                        <button type="button" title={$_('publishing-retry-map')} aria-label={$_('publishing-retry-map')} onclick={retry}><RotateCw size={18} /></button>
                    {:else if status === 'ready' && !sandbox}
                        <button type="button" title={$_('trail-map-reset-view')} aria-label={$_('trail-map-reset-view')} onclick={() => { onselect(''); fit(); }}><LocateFixed size={18} /></button>
                    {/if}
                    {#if hasPins && !sandbox}
                        <button type="button" title={$_(showStops ? 'hide-waypoints' : 'show-waypoints')} aria-label={$_('composer-points')} aria-pressed={showStops}
                            onclick={() => { showStops = !showStops; onselect(''); }}><MapPin size={18} /></button>
                    {/if}
                    <button type="button" aria-pressed={expanded} title={expandLabel} aria-label={expandLabel} onclick={() => expanded = !expanded}>
                        {#if expanded}<Minimize size={17} />{:else}<Maximize size={17} />{/if}
                    </button>
                </div>
            {/snippet}
        </ReadonlyMap>
    </div>
    {#if profile}<ElevationProfile {profile} interactive bind:sample />{/if}
</div>

<style>
    .route-cover.interactive { display: flex; flex-direction: column; min-width: 0; min-height: 0; aspect-ratio: auto; height: 100%; }
    .route-cover.expanded { position: fixed; inset: 0; z-index: 40; height: 100dvh; }
    :global(body:has(.route-cover.expanded)) { overflow: hidden; }
    .map-frame { position: relative; flex: 1; min-height: 0; container-type: size; }
    .map-frame :global([data-map-state]:not([data-map-state=ready]) #map-frame) { opacity: 0; visibility: hidden; }
    .outline-route, .markers { position: absolute; inset: 0; width: 100%; height: 100%; pointer-events: none; }
    .markers { z-index: 1; }
    .markers :global(.pin), .markers :global(.stop-popover) { pointer-events: auto; }
    .tools { position: absolute; bottom: 1rem; left: 1rem; display: flex; z-index: 5; overflow: hidden; }
    .tools, .map-frame :global(.maplibregl-ctrl-group) {
        border-radius: .8rem; background: var(--cover-controls); color: var(--cover-ink);
        border: 1px solid var(--cover-grid); box-shadow: 0 2px 10px #15171710;
    }
    .tools button, .map-frame :global(.maplibregl-ctrl-group > button) { cursor: pointer; display: grid; place-items: center; width: 2.5rem; height: 2.5rem; }
    .tools button + button { border-left: 1px solid var(--cover-grid); }
    .tools button:hover, .tools button[aria-pressed=true] { color: var(--cover-highlight); background: var(--cover-hover); }
    .tools button:focus-visible { outline: 2px solid var(--cover-highlight); outline-offset: -3px; }
    .map-frame :global(.maplibregl-ctrl-group > button + button) { border-color: var(--cover-grid); }
    .map-frame :global(.maplibregl-ctrl-group > button:disabled) { opacity: .55; cursor: not-allowed; }
    .map-frame :global(.maplibregl-ctrl-group > button:disabled .maplibregl-ctrl-icon) { opacity: 1; }
    .map-frame :global(.maplibregl-ctrl-group button i) { color: inherit; }
    .map-frame :global(.maplibregl-ctrl-top-right) { z-index: 6; top: .35rem; right: .35rem; }
    .map-frame :global(.maplibregl-ctrl-scale) { background: var(--cover-controls); color: var(--cover-muted); border-color: var(--cover-muted); }
    .map-frame :global(.maplibregl-ctrl-attrib) { font-size: .65rem; color: var(--cover-muted); background: var(--cover-controls); }
    .map-frame :global(.maplibregl-ctrl-attrib a) { color: inherit; }
    .map-frame :global(.maplibregl-ctrl-attrib-button) { background-color: transparent; }
    /* Anchor the menu to the top of the control rail, not below the layer button. */
    .map-frame :global(.map-style-switcher) { position: static; transform: none; --map-style-offset: none; }
    .map-frame :global(.map-style-switcher > div) {
        right: calc(100% + .6rem); top: .65rem; margin: 0;
        color: rgb(var(--content)); max-height: min(24rem, 100cqh - 4rem);
    }
    :global(.dark) .map-frame :global(.maplibregl-ctrl-group > button .maplibregl-ctrl-icon),
    :global(.dark) .map-frame :global(.maplibregl-ctrl-attrib-button) { filter: invert(1); }
    @container (height < 27rem) or (width < 36rem) {
        .map-frame :global(.maplibregl-ctrl-top-right) { top: 0; right: 0; }
        .map-frame :global(.maplibregl-ctrl-group > button:is(.maplibregl-ctrl-zoom-in, .maplibregl-ctrl-zoom-out)) { display: none; }
        .map-frame :global(.maplibregl-ctrl-group > .maplibregl-ctrl-compass) { border: 0; }
    }
    @container (width < 36rem) {
        .map-frame :global(.maplibregl-ctrl-bottom-right), .map-frame :global(.credits) { max-width: calc(100cqw - 9rem); }
        .map-frame :global(.maplibregl-ctrl-attrib) { margin: .5rem; font-size: .6rem; line-height: 1.25; overflow-wrap: anywhere; }
        .map-frame :global(.maplibregl-ctrl-attrib-inner) { padding-block: .25rem; }
        .map-frame :global(.map-style-switcher > div) { max-height: min(24rem, 100cqh - 4.5rem); }
        .tools { bottom: .5rem; left: .6rem; }
    }
    @container (width < 36rem) and (height < 19rem) {
        .map-frame :global(.maplibregl-ctrl-group > button) { height: 2.1rem; width: 2.1rem; }
        .map-frame :global(.maplibregl-ctrl-scale) { display: none; }
    }
</style>
