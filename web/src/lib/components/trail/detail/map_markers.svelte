<script lang="ts">
    import type { Map as LiveMap } from "maplibre-gl";
    import Supercluster from "supercluster";
    import { _ } from "svelte-i18n";
    import Layers from "@lucide/svelte/icons/layers";
    import X from "@lucide/svelte/icons/x";
    import { located } from "#lib/components/operations/route_geometry.ts";
    import type { coverGeometry } from "../cover/geometry";
    import type { Sample } from "../cover/track";
    import type { DetailStop } from "./stops";
    import StopMeta from "./stop_meta.svelte";

    let { map, fit, geometry, stops, selected, onselect, sample }: {
        map?: LiveMap;
        fit?: () => void;
        geometry: ReturnType<typeof coverGeometry>;
        stops: DetailStop[];
        selected: string;
        onselect: (id: string) => void;
        sample?: Sample;
    } = $props();

    const active = $derived(stops.find(stop => stop.id === selected && stop.number));
    const features = $derived(stops.flatMap(stop => stop.number && located(stop.point) ? [{
        type: "Feature" as const, properties: { stop },
        geometry: { type: "Point" as const, coordinates: [stop.point.lon, stop.point.lat] },
    }] : []));
    // A stop selected from the list must stay distinct, even inside a dense photo cluster.
    const index = $derived(new Supercluster<{ stop: DetailStop }>({ radius: 40, maxZoom: 17 }).load(
        features.filter(pin => pin.properties.stop !== active),
    ));
    let viewport = $state.raw<{ lng: number; zoom: number }>();
    $effect(() => {
        const target = map;
        if (!target) { viewport = undefined; return; }
        // fitBounds emits synchronously during resize. Publish a fresh view without
        // reading reactive state, or the fit effect will subscribe to its own move.
        const update = () => { viewport = { lng: target.getCenter().lng, zoom: target.getZoom() }; };
        update();
        const move = target.on("move", update);
        const click = target.on("click", () => onselect(""));
        return () => { move.unsubscribe(); click.unsubscribe(); };
    });
    // MapLibre and the first-paint/offline SVG use the same positions and marker UI.
    function project(lon: number, lat: number) {
        const center = viewport?.lng ?? (geometry.bounds[0] + geometry.bounds[2]) / 2;
        const x = lon + 360 * Math.round((center - lon) / 360);
        return map ? map.project([x, lat]) : geometry.project(x, lat);
    }
    const zoom = $derived(Math.floor(viewport?.zoom ?? geometry.zoom));
    const pins = $derived.by(() => {
        const result = index.getClusters([-180, -90, 180, 90], zoom);
        const focus = active && features.find(pin => pin.properties.stop === active);
        if (focus) result.push(focus);
        return result;
    });
    const start = $derived(geometry.route.coordinates[0][0]);
    const end = $derived(geometry.route.coordinates.at(-1)!.at(-1)!);
    const a = $derived(project(start[0], start[1]));
    const b = $derived(project(end[0], end[1]));
    const loop = $derived(Math.hypot(a.x - b.x, a.y - b.y) < 37);
    const duration = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 300;
    $effect(() => {
        if (!map || !active || !located(active.point)) return;
        map.easeTo({ center: [active.point.lon, active.point.lat], zoom: Math.max(16, map.getZoom()), duration: duration() });
    });
    $effect(() => {
        // A previous pin selection may have zoomed the inspected section off the screen.
        if (sample && map && !map.getBounds().contains([sample[0], sample[1]])) fit?.();
    });
</script>

{#each pins as pin ('cluster' in pin.properties ? `group-${pin.properties.cluster_id}` : `stop-${pin.properties.stop.id}`)}
    {@const [lon, lat] = pin.geometry.coordinates}
    {@const pos = project(lon, lat)}
    {#if pos.x > -30 && pos.y > -30 && pos.x < geometry.width + 30 && pos.y < geometry.height + 30}
        {#if 'cluster' in pin.properties}
            {@const group = pin.properties}
            <button class="pin group-pin" style:left="{pos.x}px" style:top="{pos.y}px" type="button"
                aria-label="{$_('composer-points')} × {group.point_count} · {$_(map ? 'map-zoom-in' : 'publishing-read-route')}"
                onclick={() => {
                    if (!map) {
                        const first = index.getLeaves(group.cluster_id, 1)[0];
                        if (first) onselect(first.properties.stop.id);
                        return;
                    }
                    const expanded = index.getClusterExpansionZoom(group.cluster_id);
                    onselect("");
                    map.easeTo({ center: [lon, lat], zoom: Math.max(expanded, map.getZoom() + 1), duration: duration() });
                }}>
                <Layers size={12} strokeWidth={2.3} />{group.point_count}
            </button>
        {:else}
            {@const stop = pin.properties.stop}
            {@const label = `${stop.number} · ${stop.name || $_('composer-unnamed')}`}
            <button class="pin stop-pin" type="button" title={label} aria-label={label} aria-pressed={stop.id === selected}
                style:left="{pos.x}px" style:top="{pos.y}px" onclick={() => onselect(stop.id === selected ? '' : stop.id)}>
                {stop.number}
                {#if stop.images[0]}<img src={stop.images[0].src} alt="" onerror={event => event.currentTarget.setAttribute('hidden', '')} />{/if}
            </button>
        {/if}
    {/if}
{/each}

<span class="endpoint start" class:loop style:left="{a.x}px" style:top="{a.y}px" title={$_('detail-start')}>{$_('detail-start')}</span>
<span class="endpoint finish" class:loop style:left="{b.x}px" style:top="{b.y}px" title={$_('detail-finish')}>{$_('detail-finish')}</span>
{#if active && located(active.point)}
    {@const pos = project(active.point.lon, active.point.lat)}
    {#if pos.x >= 0 && pos.x <= geometry.width && pos.y >= 0 && pos.y <= geometry.height}
        <div class="stop-popover" class:below={pos.y < 143} style:left="{Math.max(116, Math.min(geometry.width - 116, pos.x))}px" style:top="{pos.y}px">
            <div class="flex items-center justify-between gap-1">
                <strong class="truncate text-sm">{active.number} · {active.name || $_('composer-unnamed')}</strong>
                <button type="button" class="grid size-7 shrink-0 cursor-pointer place-items-center rounded-full hover:bg-muted" aria-label={$_('close')} onclick={() => onselect('')}><X size={16} /></button>
            </div>
            <StopMeta stop={active} />
            {#if active.text}<p class="mt-1 line-clamp-2 text-xs leading-relaxed wrap-anywhere">{active.text}</p>{/if}
            {#if active.images[0]}<a href={active.images[0].src} target="_blank" rel="noopener noreferrer"><img class="mt-2 h-16 w-full rounded-md object-cover" src={active.images[0].src} alt={active.images[0].title || active.name} /></a>{/if}
        </div>
    {/if}
{/if}
{#if sample}
    {@const pos = project(sample[0], sample[1])}
    <span class="cursor-dot" style:left="{pos.x}px" style:top="{pos.y}px"></span>
{/if}

<style>
    .pin, .endpoint, .cursor-dot {
        position: absolute; transform: translate(-50%, -50%); border-radius: 2rem;
        display: flex; justify-content: center; align-items: center;
        font: 700 .72rem/1 "IBMPlexSans", sans-serif; box-shadow: 0 1px 4px #18171240;
    }
    .pin { cursor: pointer; background: #22282e; color: #fff; min-width: 1.5rem;
        height: 1.5rem; padding: 0 .21rem; border: 2px solid #fffdf8; }
    :global(.dark) .pin { background: #29343e; border-color: #c9d2da; }
    .group-pin { gap: .15rem; padding-inline: .32rem; height: 1.65rem; box-shadow: 0 0 0 2px color-mix(in srgb, var(--cover-ink) 16%, transparent); }
    .stop-pin img { position: absolute; inset: -4px; width: calc(100% + 8px); max-width: none; height: calc(100% + 8px); object-fit: cover; border: 2px solid var(--cover-paper); border-radius: 50%; }
    .pin:hover, .pin:focus-visible, .pin[aria-pressed=true] { z-index: 2; outline: 3px solid var(--cover-route); }
    .endpoint { pointer-events: none; background: #167454; color: white; padding: 0 .45rem; border: 2px solid white; height: 1.7rem; transform: translate(-50%, -125%); white-space: nowrap; }
    .endpoint::after { content: ""; position: absolute; top: 100%; width: 2px; height: .58rem; background: inherit; }
    .finish { background: #bd4012; }
    .start.loop { transform: translate(-100%, -125%); }
    .finish.loop { transform: translate(0, -125%); }
    .start.loop::after { right: .15rem; }
    .finish.loop::after { left: .15rem; }
    .stop-popover { position: absolute; z-index: 3; width: 13.5rem; padding: .48rem .65rem .75rem .8rem; background: rgb(var(--background)); color: rgb(var(--content)); border-radius: .85rem; box-shadow: 0 4px 24px #0002; transform: translate(-50%, calc(-100% - 1.4rem)); }
    .stop-popover.below { transform: translate(-50%, 1.4rem); }
    .cursor-dot { z-index: 4; pointer-events: none; width: 1.1rem; aspect-ratio: 1; background: white; border: 4px solid var(--cover-route); box-shadow: 0 0 0 .35rem #f45b1f40; }
</style>
