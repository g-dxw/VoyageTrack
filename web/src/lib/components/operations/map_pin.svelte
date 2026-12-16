<script lang="ts">
    import { Marker, type Map } from "maplibre-gl";
    import { onMount } from "svelte";
    import type { Location } from "./route_geometry";

    let {
        map,
        position,
        title,
        number,
        selected = false,
        ghost = false,
        onclick,
        onmove,
    }: {
        map: Map;
        position: Location;
        title: string;
        number?: number;
        selected?: boolean;
        ghost?: boolean;
        onclick: () => void;
        onmove?: (location: Location) => void;
    } = $props();
    let pin = $state.raw<Marker>();
    let button: HTMLButtonElement;
    onMount(() => {
        button = document.createElement("button");
        button.type = "button";
        // The map owns the marker's DOM and positioning transform.
        button.addEventListener("click", (event) => {
            event.stopPropagation();
            onclick();
        });
        const marker = new Marker({ element: button, clickTolerance: 5 }).setLngLat([position.lon, position.lat]).addTo(map);
        marker.on("dragend", () => {
            const { lng, lat } = marker.getLngLat().wrap();
            if (onmove) onmove({ lon: lng, lat });
            else marker.setLngLat([position.lon, position.lat]);
        });
        pin = marker;
        return () => {
            marker.remove();
        };
    });
    $effect(() => {
        if (!pin) return;
        pin.setLngLat([position.lon, position.lat]);
        pin.setDraggable(!!onmove);
        button.classList.add("editor-pin");
        button.classList.toggle("vertex", number == null);
        button.classList.toggle("is-selected", selected);
        button.classList.toggle("ghost", ghost);
        button.textContent = number === 0 ? "–" : (number?.toString() ?? "");
        button.title = title;
        button.setAttribute("aria-label", title);
        button.setAttribute("aria-pressed", String(selected));
        button.dataset.testid = number == null ? "route-vertex" : "waypoint-pin";
    });
</script>

<style>
    :global(.editor-pin) {
        width: 26px;
        height: 26px;
        padding: 0;
        display: grid;
        place-content: center;
        cursor: pointer;
        border-radius: 50%;
        background: #243849;
        border: 2px solid white;
        color: white;
        font: 700 12px/1 system-ui;
        box-shadow: 0 1px 5px #13212e66;
        z-index: 1;
    }
    :global(.editor-pin.vertex) {
        width: 16px;
        height: 16px;
        border: 3px solid #3549bb;
        background: white;
    }
    :global(.editor-pin.ghost) {
        opacity: 0.6;
        border-style: dashed;
    }
    :global(.editor-pin:hover),
    :global(.editor-pin:focus-visible),
    :global(.editor-pin.is-selected) {
        background: var(--color-primary);
        border-color: white;
        z-index: 3;
        outline: 4px solid #ff652e55;
        box-shadow: 0 2px 8px #13161655;
    }
    :global(.editor-pin.is-selected:not(.vertex)) {
        width: 34px;
        height: 34px;
        font-size: 14px;
    }
</style>
