<script lang="ts">
    import { _ } from "svelte-i18n";
    import { tick } from "svelte";
    import LocateFixed from "@lucide/svelte/icons/locate-fixed";
    import { sanitizeHTML, sanitizeWaypointHTML } from "#lib/util/sanitize_html.ts";
    import type { DetailStop } from "./stops";
    import StopMeta from "./stop_meta.svelte";

    let { stops, selected, onselect, legacy = false, canLocate }: {
        stops: DetailStop[];
        selected: string;
        onselect: (id: string) => void;
        legacy?: boolean;
        canLocate: boolean;
    } = $props();
    let list: HTMLOListElement;
    $effect(() => {
        if (!selected || !list || !window.matchMedia('(min-width: 54rem)').matches) return;
        void tick().then(() => list?.querySelector('[aria-pressed=true]')?.scrollIntoView({ block: 'nearest' }));
    });
</script>

<ol bind:this={list} data-testid="stop-list">
    {#each stops as stop, i (stop.id)}
        {@const name = stop.name || $_('publishing-unnamed-point', { values: { number: i + 1 } })}
        <li class:active={stop.id === selected}>
            {#if stop.number && canLocate}
                <button type="button" aria-pressed={stop.id === selected} onclick={() => onselect(stop.id)}>
                    <span class="number">{stop.number}</span>
                    <span class="min-w-0 flex-1 wrap-anywhere">{name}</span><LocateFixed size={16} />
                </button>
            {:else}
                <h3 class="font-semibold wrap-anywhere">{name}</h3>
            {/if}
            <div class:indented={stop.number && canLocate}>
                <StopMeta {stop} />
                {#if stop.title && stop.title !== name}<h4 class="mt-1 text-sm font-semibold wrap-anywhere">{stop.title}</h4>{/if}
                {#if stop.point.description && !stop.photoLink}
                    <div class="prose prose-sm mt-1 max-w-none wrap-anywhere dark:prose-invert">{@html legacy ? sanitizeWaypointHTML(stop.point.description) : sanitizeHTML(stop.point.description)}</div>
                {/if}
                {#if stop.point.lat != null && stop.point.lon != null}
                    <p class="mt-1 text-xs text-muted-foreground tabular-nums" title={$_('publishing-point-coordinates')}>{stop.point.lat.toFixed(5)}, {stop.point.lon.toFixed(5)}</p>
                {/if}
                {#each stop.images as image}
                    <figure class="mt-2">
                        <a href={image.src} target="_blank" rel="noopener noreferrer"><img src={image.src} alt={image.title || name} loading="lazy" class="max-h-52 w-full rounded-lg object-cover" /></a>
                        {#if image.caption || image.title}<figcaption class="mt-1 text-sm wrap-anywhere">{[image.title, image.caption].filter(Boolean).join(' · ')}</figcaption>{/if}
                    </figure>
                {/each}
            </div>
        </li>
    {:else}
        <li class="text-sm text-muted-foreground">{$_('composer-none')}</li>
    {/each}
</ol>

<style>
    li { padding: .7rem var(--panel-gutter) 1rem; border-bottom: 1px solid rgb(var(--separator)); }
    .active { background: var(--brand-soft); }
    button { display: flex; align-items: center; gap: .65rem; text-align: left; width: 100%; min-height: 2.75rem; font-weight: 600; cursor: pointer; scroll-margin-block: 4rem; }
    button:hover, .active button { color: var(--brand-ink); }
    .number { display: grid; place-items: center; background: rgb(var(--content)); color: rgb(var(--background)); font-size: .75rem; border-radius: 2rem; min-width: 1.65rem; height: 1.65rem; }
    .active .number { background: var(--brand-ink); color: var(--brand-soft); }
    .indented { margin-left: 2.3rem; }
</style>
