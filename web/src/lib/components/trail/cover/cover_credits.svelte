<script lang="ts">
    import type { Trail } from "#lib/models/trail.ts";
    import { useMapCover } from "./track";

    // Card grids share one attribution outside the links; the interactive map has its own.
    let { trails }: { trails?: Trail[] } = $props();
</script>

{#if !trails || trails.some(trail => useMapCover(trail))}
    <div class={trails ? "flex flex-wrap items-center justify-end gap-x-1.5 py-2 text-xs text-muted-foreground" : "credits"}>
        {#if !trails}<a href="https://openfreemap.org/" target="_blank" rel="noopener noreferrer">OpenFreeMap</a> · {/if}
        <a href="https://openmaptiles.org/" target="_blank" rel="noopener noreferrer">© OpenMapTiles</a> ·
        <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">© OpenStreetMap</a>
    </div>
{/if}

<style>
    .credits {
        position: absolute; bottom: 0; right: 0; padding: .25rem .4rem;
        border-top-left-radius: .4rem; background: var(--cover-controls);
        font-size: clamp(.56rem, 1.1cqi, .68rem); color: var(--cover-credits);
    }
    a { pointer-events: auto; }
    a:hover { text-decoration: underline; }
</style>
