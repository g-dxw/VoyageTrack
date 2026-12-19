<script lang="ts">
    import { _ } from "svelte-i18n";
    import { mapControlLocale } from "#lib/util/map_i18n.ts";
    import { coverGeometry } from "./geometry";
    import type { CoverTrack } from "./track";
    import type { mountCoverMap } from "./map";

    let { track, visible = true, pending = false, basemap }: {
        track: CoverTrack | null;
        visible?: boolean;
        pending?: boolean;
        basemap: boolean;
    } = $props();
    let host: HTMLDivElement;
    let width = $state(0), height = $state(0);
    const geometry = $derived(track && coverGeometry(track, false, width || 300, height || 400));
    const unavailable = $derived(visible && !geometry && !pending);
    let map = $state.raw<ReturnType<typeof mountCoverMap>>();
    let mapState = $state<"loading" | "ready" | "fallback">("loading");
    const mapReady = $derived(basemap && mapState === "ready");

    // Third-party tile coordinates would reveal the location of an unpublished route.
    const canMount = $derived(basemap && visible && !!geometry);
    $effect(() => {
        if (!canMount) return;
        let disposed = false;
        mapState = "loading";
        const locale = mapControlLocale($_);
        const fail = () => { if (!disposed) mapState = "fallback"; };
        const timeout = setTimeout(fail, 12000);
        let instance: typeof map;
        import("./map").then(({ mountCoverMap }) => {
            if (disposed) return;
            instance = mountCoverMap(host, locale, () => {
                clearTimeout(timeout);
                if (!disposed) mapState = "ready";
            }, fail);
            map = instance;
        }).catch(fail);
        return () => {
            disposed = true;
            clearTimeout(timeout);
            instance?.remove();
            map = undefined;
            mapState = "loading";
        };
    });
    $effect(() => { if (canMount && geometry) map?.update(geometry); });
</script>

<div class="map-frame" bind:clientWidth={width} bind:clientHeight={height}
    data-map-state={unavailable ? 'fallback' : !basemap && geometry ? 'ready' : mapState}>
    <div class="map-surface" bind:this={host} aria-hidden="true" class:ready={mapReady}></div>
    {#if !mapReady && geometry}
        <svg class="outline-route" viewBox="0 0 {geometry.width} {geometry.height}" aria-hidden="true">
            <path d={geometry.path} stroke="var(--cover-route)" stroke-width="3" vector-effect="non-scaling-stroke" stroke-linejoin="round" stroke-linecap="round" fill="none" />
        </svg>
    {:else if unavailable}
        <div class="unavailable">{$_('publishing-route-unavailable')}</div>
    {/if}
</div>

<style>
    .map-frame { position: absolute; inset: 0; overflow: hidden; pointer-events: none; }
    .map-surface, .outline-route { position: absolute; inset: 0; width: 100%; height: 100%; }
    .map-surface { color: #20242b; visibility: hidden; }
    .map-surface.ready { visibility: visible; }
    @media (prefers-reduced-motion: no-preference) {
        .map-frame :is(.map-surface, .outline-route) {
            transform: scale(var(--cover-zoom, 1));
            transition: transform .46s cubic-bezier(.2,.65,.3,1);
        }
    }
    .unavailable { position: absolute; inset: 38% 10% auto; text-align: center; color: var(--cover-muted); font-size: 3.5cqi; }
    .outline-route { pointer-events: none; }
    @container (width < 10rem) {
        .outline-route path { stroke-width: 1.5; }
    }
</style>
