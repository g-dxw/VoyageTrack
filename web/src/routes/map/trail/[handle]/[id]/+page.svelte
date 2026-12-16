<script lang="ts">
    import { page } from "$app/state";
    import MetaTags from "#lib/components/base/meta_tags.svelte";
    import ReadonlyMap from "#lib/components/publishing/readonly_map.svelte";
    import { formatDistance, formatElevation, formatTimeHHMM, formatHTMLAsText } from "#lib/util/format_util.ts";
    import { sanitizeHTML } from "#lib/util/sanitize_html.ts";
    import { _ } from "svelte-i18n";
    import { getFileURL } from "#lib/util/file_util.ts";
    import { publicationAssetURL } from "#lib/components/publishing/article_view.ts";
    import { articlePoints } from "#lib/components/publishing/map_preview.ts";
    let { data } = $props();
    const publishedPoints = $derived(data.publication ? articlePoints(data.publication.document) : null);
    const mapPoints = $derived(publishedPoints?.waypoints ?? data.trail.expand?.waypoints_via_trail);
    const sidebarPoints = $derived(publishedPoints?.points ?? data.trail.expand?.waypoints_via_trail ?? []);
    const articleTags = $derived([...new Set(data.trail.expand?.tags?.map(tag => tag.name) || [])]);
    const coverURL = $derived(data.publication ? publicationAssetURL(data.publication.assets.find(asset => asset.id === data.publication?.document.coverAssetId)) : "");
    const openGraph = $derived({title:data.publication?.name || data.trail.name,description:data.publication?.document.summary || formatHTMLAsText(data.trail.description || ""),url:page.url.origin+page.url.pathname,type:"article",article:{publishedTime:data.publication?.publishedAt || data.trail.created,modifiedTime:data.publication?.publishedAt || data.trail.updated,authors:[`${page.url.origin}/profile/${page.params.handle}`],tags:articleTags},images:coverURL ? [{url:page.url.origin+coverURL}] : data.trail.photos.map(photo => ({url:new URL(getFileURL(data.trail,photo),page.url.origin).href}))});
    const name = $derived(data.publication?.name || data.trail.name);
    const metrics = $derived(data.publication?.track || data.trail);
    const articleURL = $derived(`/trail/view/${encodeURIComponent(page.params.handle!)}/${page.params.id}${page.url.searchParams.has("share") ? `?share=${encodeURIComponent(page.url.searchParams.get("share")!)}` : ""}`);
</script>
<MetaTags title={`${name} | ${$_("map")} | VoyageTrack`} {openGraph} />
<main class="route-map grid min-w-0 grid-cols-1 @3xl/public:grid-cols-[20rem_minmax(0,1fr)]">
    <aside class="min-w-0 space-y-5 border-b border-input-border bg-background p-4 sm:p-5 @3xl/public:overflow-y-auto @3xl/public:border-b-0 @3xl/public:border-r">
        <a href={articleURL} class="inline-flex min-h-11 items-center gap-2 text-sm font-medium underline underline-offset-4"><i class="fa fa-arrow-left" aria-hidden="true"></i>{$_("publishing-back-to-article")}</a><h1 class="text-2xl font-bold text-balance wrap-anywhere">{name}</h1>
        <p class="text-sm text-content/70 wrap-anywhere">{data.publication?.document.summary || formatHTMLAsText(data.trail.description || "")}</p>
        <dl class="grid grid-cols-2 gap-4 border-y border-input-border py-4 text-sm"><div><dt class="text-content/60">{$_("distance")}</dt><dd class="mt-1 font-semibold">{formatDistance(metrics.distance)}</dd></div><div><dt class="text-content/60">{$_("publishing-recorded-duration")}</dt><dd class="mt-1 font-semibold">{formatTimeHHMM(metrics.duration)}</dd></div><div><dt class="text-content/60">{$_("elevation-gain")}</dt><dd class="mt-1 font-semibold">{formatElevation(metrics.elevation_gain)}</dd></div><div><dt class="text-content/60">{$_("elevation-loss")}</dt><dd class="mt-1 font-semibold">{formatElevation(metrics.elevation_loss)}</dd></div></dl>
        {#if sidebarPoints.length}<section class="hidden space-y-3 @3xl/public:block"><h2 class="font-semibold">{$_("publishing-route-points")}</h2>{#each sidebarPoints as point,index}<details class="rounded-lg border border-input-border p-3"><summary class="cursor-pointer font-medium wrap-anywhere">{point.name || $_("publishing-unnamed-point",{values:{number:index+1}})}</summary><div class="prose mt-3 max-w-none text-sm dark:prose-invert wrap-anywhere">{@html sanitizeHTML(point.description)}</div></details>{/each}</section>{/if}
        <p class="hidden text-sm text-content/60 @3xl/public:block">{$_("publishing-map-controls-note")}</p>
    </aside>
    <div class="map-canvas min-w-0" data-testid="readonly-map"><ReadonlyMap trails={[data.trail]} waypoints={mapPoints} activeTrail={0} showTerrain={true} showSandboxControl={true} mapOptions={{canvasContextAttributes:{preserveDrawingBuffer:true}}} /></div>
</main>
<style>.route-map { height: calc(100dvh - var(--app-header-height)); min-height: 38rem; }.map-canvas {min-height: 28rem;} @container public (width < 48rem){.route-map{height:auto;}.map-canvas{height:70dvh;}}</style>
