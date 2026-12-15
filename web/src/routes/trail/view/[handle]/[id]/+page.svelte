<script lang="ts">
    import { page } from "$app/state";
    import MetaTags from "#lib/components/base/meta_tags.svelte";
    import ArticleRenderer from "#lib/components/publishing/article_renderer.svelte";
    import LegacyArticle from "#lib/components/publishing/legacy_article.svelte";
    import ReadonlyMap from "#lib/components/publishing/readonly_map.svelte";
    import { formatHTMLAsText } from "#lib/util/format_util.ts";
    import { _ } from "svelte-i18n";
    import { getFileURL } from "#lib/util/file_util.ts";
    import { publicationAssetURL } from "#lib/components/publishing/article_view.ts";
    import { articlePoints } from "#lib/components/publishing/map_preview.ts";
    let { data } = $props();
    const publishedPoints = $derived(data.publication ? articlePoints(data.publication.document) : null);
    const mapPoints = $derived(publishedPoints?.waypoints ?? data.trail.expand?.waypoints_via_trail);
    const articleTags = $derived([...new Set(data.trail.expand?.tags?.map(tag => tag.name) || [])]);
    const coverURL = $derived(data.publication ? publicationAssetURL(data.publication.assets.find(asset => asset.id === data.publication?.document.coverAssetId)) : "");
    const openGraph = $derived({title:data.publication?.name || data.trail.name,description:data.publication?.document.summary || formatHTMLAsText(data.trail.description || ""),url:page.url.origin+page.url.pathname,type:"article",article:{publishedTime:data.publication?.publishedAt || data.trail.created,modifiedTime:data.publication?.publishedAt || data.trail.updated,authors:[`${page.url.origin}/profile/${page.params.handle}`],tags:articleTags},images:coverURL ? [{url:page.url.origin+coverURL}] : data.trail.photos.map(photo => ({url:new URL(getFileURL(data.trail,photo),page.url.origin).href}))});
    const name = $derived(data.publication?.name || data.trail.name);
    const author = $derived(data.publication?.author.name || data.trail.expand?.author?.preferred_username || $_("publishing-route-author"));
    const mapURL = $derived(`/map/trail/${encodeURIComponent(page.params.handle!)}/${page.params.id}${page.url.searchParams.has("share") ? `?share=${encodeURIComponent(page.url.searchParams.get("share")!)}` : ""}`);
</script>
<MetaTags title={`${name} | VoyageTrack`} {openGraph} />
<main class="mx-auto w-full max-w-6xl space-y-8 px-4 py-6 sm:px-8 sm:py-10">
    <nav class="flex flex-wrap items-center gap-2 text-sm text-content/60" aria-label={$_("publishing-breadcrumb")}><a class="min-h-11 inline-flex items-center hover:underline" href="/trails">{$_("publishing-plaza-title")}</a><span aria-hidden="true">/</span><span class="min-w-0 wrap-anywhere">{name}</span></nav>
    <header class="flex flex-col justify-between gap-5 sm:flex-row sm:items-start"><div class="min-w-0 space-y-3"><div class="flex flex-wrap gap-2 text-sm">{#if data.trail.expand?.category?.name}<span class="rounded-md border border-input-border px-2 py-1">{data.trail.expand.category.name}</span>{/if}{#if !data.trail.public}<span class="rounded-md border border-input-border px-2 py-1">{$_("publishing-private-route")}</span>{/if}</div><h1 class="text-3xl font-bold text-balance wrap-anywhere sm:text-4xl">{name}</h1><p class="text-sm text-content/60">{author}{#if data.trail.date}<span class="mx-2" aria-hidden="true">·</span>{data.trail.date.slice(0,10)}{/if}</p></div><a href={mapURL} class="btn-primary inline-flex min-h-11 shrink-0 items-center justify-center gap-2"><i class="fa fa-map" aria-hidden="true"></i>{$_("publishing-view-map")}</a></header>
    {#if data.publication}<ArticleRenderer document={data.publication.document} assets={data.publication.assets} name={data.publication.name} track={data.publication.track} showTitle={false} />{:else}<LegacyArticle trail={data.trail} />{/if}
    <section class="space-y-4 border-t border-input-border pt-6"><div class="flex flex-wrap items-center justify-between gap-3"><h2 class="text-2xl font-semibold">{$_("publishing-map-preview")}</h2><a href={mapURL} class="inline-flex min-h-11 items-center gap-2 font-medium underline underline-offset-4">{$_("publishing-view-map")} <i class="fa fa-arrow-right" aria-hidden="true"></i></a></div><div class="h-80 overflow-hidden rounded-xl border border-input-border"><ReadonlyMap trails={[data.trail]} waypoints={mapPoints} showElevation={false} showFullscreen={false} showStyleSwitcher={false} /></div><p class="text-sm text-content/60">{$_("publishing-map-preview-note")}</p></section>
</main>
