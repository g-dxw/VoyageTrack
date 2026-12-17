<script lang="ts">
    import { _ } from "svelte-i18n";
    import Camera from "@lucide/svelte/icons/camera";
    import type { DetailStop } from "./stops";
    let { stop }: { stop: DetailStop } = $props();
</script>

<div class="flex flex-wrap items-center gap-x-2 text-xs leading-5 text-muted-foreground tabular-nums">
    {#if stop.distance != null}<span>{(stop.distance / 1000).toFixed(2)} km</span>{/if}
    {#if stop.elevation != null}<span>{$_('altitude')} {Math.round(stop.elevation)} m</span>{/if}
    {#if stop.photoLink}
        <a class="inline-flex items-center gap-1 text-accent-foreground hover:underline" href={stop.photoLink} target="_blank" rel="noopener noreferrer"><Camera size={13} />{$_('detail-photo')}</a>
    {/if}
</div>
