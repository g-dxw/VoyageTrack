<script lang="ts">
    import ArrowRight from "@lucide/svelte/icons/arrow-right";
    import Mountain from "@lucide/svelte/icons/mountain-snow";
    import type { Snippet } from "svelte";
    import { _ } from "svelte-i18n";
    import { formatHTMLAsText } from "#lib/util/format_util.ts";
    import { isVideoURL } from "#lib/util/file_util.ts";
    import RouteCover from "./route_cover.svelte";
    import { coverByline } from "./metadata";
    import type { CardCover } from "./card";

    let { cover, action, titleAs = "h2", onpreview, alt = "", fallback, thumbnail = false }: {
        cover: CardCover;
        action?: string;
        thumbnail?: boolean;
        titleAs?: "h2" | "h3";
        onpreview?: () => void;
        alt?: string;
        fallback?: Snippet;
    } = $props();
    const trail = $derived(cover.trail);
    let failed = $state("");
</script>

<div class="cover-art relative isolate aspect-[3/4] w-full min-w-0 shrink-0 overflow-hidden bg-muted text-left {thumbnail ? 'rounded-lg ring-1 ring-foreground/10' : ''}"
    aria-hidden={thumbnail || undefined} data-testid="trail-cover">
    {#if cover.kind === "route"}
        <RouteCover {trail} {thumbnail} titleAs={thumbnail ? "div" : titleAs} privateProfile={cover.privateProfile} />
    {:else}
        {@const source = cover.src}
        {#if source && failed !== source}
            {#if isVideoURL(source)}
                <video class="photo size-full object-cover" src={source} muted playsinline loop autoplay onerror={() => failed = source}></video>
            {:else}
                <img src={source} {alt} loading="lazy" decoding="async" width="640" height="853" class="photo size-full object-cover" onerror={() => failed = source} />
            {/if}
        {:else if fallback}
            {@render fallback()}
        {:else if thumbnail}
            <div class="grid size-full place-items-center text-muted-foreground"><Mountain class="size-6" /></div>
        {:else}
            <div class="flex h-full flex-col items-center justify-center gap-2 pb-12 text-muted-foreground">
                <Mountain class="size-12" strokeWidth={1.25} />{$_(source ? "publishing-image-unavailable" : "publishing-no-cover")}
            </div>
        {/if}
        {#if !thumbnail}
            {@const byline = coverByline(trail)}
            <div class="absolute inset-x-0 bottom-0 bg-linear-to-t from-black/90 via-black/65 to-transparent px-5 pt-20 pb-5 text-white">
                <svelte:element this={titleAs} class="line-clamp-2 text-xl font-semibold wrap-anywhere">{trail.name}</svelte:element>
                {#if byline}<p class="mt-1 truncate text-xs text-white/80">{byline}</p>{/if}
                {#if trail.description}<p class="mt-2 line-clamp-2 text-sm wrap-anywhere text-white/90">{formatHTMLAsText(trail.description)}</p>{/if}
            </div>
        {/if}
    {/if}
    {#if action}
        <span class="details" aria-hidden="true">
            <span class="inline-flex items-center gap-2 rounded-full bg-popover px-5 py-3 text-sm font-semibold text-popover-foreground shadow-lg ring-1 ring-foreground/10">
                {action}<ArrowRight size={17} class="text-primary" />
            </span>
        </span>
    {/if}
    {#if onpreview}
        <button type="button" aria-haspopup="dialog" aria-label={trail.name} title={action} onclick={onpreview}
            class="absolute inset-0 cursor-pointer focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary"></button>
    {/if}
</div>

<style>
    .details {
        position: absolute;
        inset: 0;
        display: grid;
        place-items: center;
        padding-bottom: 10%;
        background: radial-gradient(ellipse at 50% 46%, rgba(var(--background), .55), transparent 65%);
        opacity: var(--show-details, 0);
        pointer-events: none;
    }
    :global(a:focus-visible) .cover-art, .cover-art:has(:focus-visible) { --show-details: 1; --cover-zoom: 1.07; }
    @media (hover: hover) {
        .cover-art:hover { --show-details: 1; --cover-zoom: 1.07; }
    }
    @media (prefers-reduced-motion: no-preference) {
        .photo { transform: scale(var(--cover-zoom, 1)); transition: transform .46s cubic-bezier(.2,.65,.3,1); }
        .details { transition: opacity .2s ease; }
    }
</style>
