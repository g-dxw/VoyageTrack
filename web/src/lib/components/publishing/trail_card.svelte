<script lang="ts">
    import RouteCover from "#lib/components/trail/cover/route_cover.svelte";
    import { useMapCover } from "#lib/components/trail/cover/track.ts";
    import { coverByline } from "#lib/components/trail/cover/metadata.ts";
    import type { Trail } from "#lib/models/trail.ts";
    import { formatHTMLAsText } from "#lib/util/format_util.ts";
    import { getFileURL } from "#lib/util/file_util.ts";
    import Mountain from "@lucide/svelte/icons/mountain-snow";
    import ArrowRight from "@lucide/svelte/icons/arrow-right";
    import { _ } from "svelte-i18n";

    let { trail }: { trail: Trail } = $props();
    const href = $derived(
        `/map/trail/@${encodeURIComponent(trail.expand?.author?.preferred_username || trail.expand?.author?.username || trail.author) + (trail.domain ? `@${encodeURIComponent(trail.domain)}` : "")}/${trail.id}`
    );
    const photo = $derived(trail.photos?.[trail.thumbnail ?? 0] ?? trail.photos?.[0]);
    const source = $derived(getFileURL(trail, photo, photo?.toLowerCase().endsWith(".svg") ? undefined : "600x0"));
    let failed = $state("");
</script>

<a
    {href}
    data-sveltekit-preload-data="tap"
    class="plaza-card relative isolate block aspect-[3/4] w-full min-w-0 overflow-hidden rounded-xl bg-muted ring-1 ring-foreground/10 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-primary"
    aria-label="{trail.name} · {$_('publishing-read-route')}"
    data-testid="public-trail-card"
>
    {#if useMapCover(trail)}
        <RouteCover {trail} titleAs="h2" />
    {:else}
        {#if source && failed !== source}
            <img src={source} alt="" loading="lazy" width="640" height="853" class="photo size-full object-cover" onerror={() => (failed = source)} />
        {:else}
            <div class="flex h-full flex-col items-center justify-center gap-2 pb-12 text-muted-foreground">
                <Mountain class="size-12" strokeWidth={1.25} />{$_("publishing-no-cover")}
            </div>
        {/if}
        {@const byline = coverByline(trail)}
        <div class="absolute inset-x-0 bottom-0 bg-linear-to-t from-black/90 via-black/65 to-transparent px-5 pt-20 pb-5 text-white">
            <h2 class="line-clamp-2 text-xl font-semibold wrap-anywhere">{trail.name}</h2>
            {#if byline}<p class="mt-1 truncate text-xs text-white/80">{byline}</p>{/if}
            {#if trail.description}<p class="mt-2 line-clamp-2 text-sm wrap-anywhere text-white/90">{formatHTMLAsText(trail.description)}</p>{/if}
        </div>
    {/if}
    <span class="details" aria-hidden="true">
        <span class="inline-flex items-center gap-2 rounded-full bg-popover px-5 py-3 text-sm font-semibold text-popover-foreground shadow-lg ring-1 ring-foreground/10">
            {$_("publishing-read-route")}<ArrowRight size={17} class="text-primary" />
        </span>
    </span>
</a>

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
    .plaza-card:focus-visible { --show-details: 1; --cover-zoom: 1.07; }
    @media (hover: hover) {
        .plaza-card:hover { --show-details: 1; --cover-zoom: 1.07; }
    }
    @media (prefers-reduced-motion: no-preference) {
        .photo { transform: scale(var(--cover-zoom, 1)); transition: transform .46s cubic-bezier(.2,.65,.3,1); }
        .details { transition: opacity .2s ease; }
    }
</style>
