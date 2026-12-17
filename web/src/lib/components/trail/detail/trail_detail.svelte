<script lang="ts">
    import { afterNavigate } from "$app/navigation";
    import { onMount, tick } from "svelte";
    import { _ } from "svelte-i18n";
    import { Tabs } from "bits-ui";
    import ArrowLeft from "@lucide/svelte/icons/arrow-left";
    import MapPin from "@lucide/svelte/icons/map-pin";
    import Calendar from "@lucide/svelte/icons/calendar-days";
    import Clock from "@lucide/svelte/icons/clock-3";
    import { Button } from "#lib/components/ui/button/index.ts";
    import * as Avatar from "#lib/components/ui/avatar/index.ts";
    import ArticleRenderer from "#lib/components/publishing/article_renderer.svelte";
    import LegacyArticle from "#lib/components/publishing/legacy_article.svelte";
    import ReadonlyMap from "#lib/components/publishing/readonly_map.svelte";
    import { articlePoints } from "#lib/components/publishing/map_preview.ts";
    import type { Publication } from "#lib/models/operations.ts";
    import type { Trail } from "#lib/models/trail.ts";
    import { formatTimeHHMM } from "#lib/util/format_util.ts";
    import { outline, readCoverTrack } from "../cover/track";
    import { elevationProfile } from "../cover/geometry";
    import { lookupCoverRegion, regionLabel, trailLocation } from "../cover/metadata";
    import DetailActions from "./detail_actions.svelte";
    import DetailMap from "./detail_map.svelte";
    import DetailStats from "./detail_stats.svelte";
    import { detailStops } from "./stops";
    import StopList from "./stop_list.svelte";

    let { trail, publication, name, tags, url }: {
        trail: Trail;
        publication: Publication | null;
        name: string;
        tags: string[];
        url: string;
    } = $props();
    const author = $derived(publication?.author.name || trail.expand?.author?.preferred_username || trail.expand?.author?.username || $_('publishing-route-author'));
    const category = $derived(trail.expand?.category?.name);
    const date = $derived((publication?.track.date || trail.date)?.slice(0, 10));
    const duration = $derived(publication?.track.duration ?? trail.duration);
    let inferredRegion = $state("");
    const region = $derived(regionLabel(trailLocation(trail) || inferredRegion));
    let mounted = $state(false);
    let selected = $state("");
    let expanded = $state(false);
    let tab = $state("info");
    let viewer = $state<DetailMap>();
    let back = $state('/trails');
    let fromMap = $state(false);
    afterNavigate(({ from }) => {
        if (from?.url.pathname === '/trails' || from?.url.pathname === '/map') {
            fromMap = from.url.pathname === '/map';
            back = from.url.pathname + from.url.search;
        }
    });
    onMount(() => {
        mounted = true;
        const { lat, lon } = trail;
        if (trail.public && !trailLocation(trail) && lat != null && lon != null && (lat || lon) &&
            Math.abs(lat) <= 90 && Math.abs(lon) <= 180) {
            void lookupCoverRegion(lat, lon).then(label => inferredRegion = label);
        }
    });
    // Parse the authorized GPX once, on the client. The SSR paint only needs the saved outline.
    const track = $derived.by(() => {
        if (mounted && trail.expand?.gpx_data) {
            try { return readCoverTrack(trail.expand.gpx_data, 12000) ?? outline(trail); }
            catch { return outline(trail); }
        }
        return outline(trail);
    });
    const profile = $derived(track && elevationProfile(track.lines, trail.distance));
    const stops = $derived(detailStops(publication, trail.expand?.waypoints_via_trail ?? [], track));
    const article = $derived(publication && {
        ...publication.document, blocks: publication.document.blocks.filter(block => block.type !== 'waypoint' || !block.point),
    });
    const waypoints = $derived(publication ? articlePoints(publication.document).waypoints : trail.expand?.waypoints_via_trail);
    function choosePin(id: string) {
        selected = id;
        if (id) tab = 'points';
    }
    async function locate(id: string) {
        if (selected === id) { selected = ''; await tick(); }
        selected = id;
        viewer?.reveal();
    }
</script>

<main class="trail-detail" data-testid="trail-detail">
    <header inert={expanded}>
        <Button variant="ghost" href={back} class="h-11 gap-2 px-2 text-muted-foreground" aria-label={$_(fromMap ? 'map' : 'publishing-plaza-title')}>
            <ArrowLeft class="size-5" /><span class="hidden min-[350px]:inline">{$_(fromMap ? 'map' : 'publishing-plaza-title')}</span>
        </Button>
        <div class="title">
            <h1 class="truncate text-xl font-semibold tracking-tight" title={name}>{name}</h1>
            {#if category}<span class="category">{$_(category, { default: category })}</span>{/if}
        </div>
        <DetailActions {trail} {name} {url} />
    </header>
    <div class="map-column">
        {#if track}
            <DetailMap bind:this={viewer} bind:expanded {track} {profile} {stops} {selected} onselect={choosePin} {trail} {waypoints} />
        {:else if mounted || !trail.expand?.gpx_data}
            <ReadonlyMap trails={[trail]} {waypoints} showTerrain showSandboxControl />
        {/if}
    </div>
    <aside aria-label={name} inert={expanded}>
        <div class="author">
            <Avatar.Root size="lg">
                {#if trail.expand?.author?.icon}<Avatar.Image src={trail.expand.author.icon} alt="" />{/if}
                <Avatar.Fallback class="bg-secondary font-semibold text-secondary-foreground">{author[0]?.toUpperCase()}</Avatar.Fallback>
            </Avatar.Root>
            <div class="min-w-0 flex-1">
                <div class="mobile-title mb-1 text-xl font-bold tracking-tight wrap-anywhere">{name}</div>
                <div class="flex items-center gap-2">
                    <span class="truncate font-semibold">{author}</span>
                    {#if !trail.public}<span class="category">{$_('publishing-private-route')}</span>{/if}
                    {#if category}<span class="category mobile-title">{$_(category, { default: category })}</span>{/if}
                </div>
                <div class="meta mt-1 flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted-foreground">
                    {#if region}<span><MapPin size={13} />{region}</span>{/if}
                    {#if date}<span><Calendar size={13} />{date}</span>{/if}
                </div>
            </div>
        </div>
        <Tabs.Root bind:value={tab} class="flex min-w-0 flex-col">
            <Tabs.List aria-label={name} class="tabs sticky top-0 z-10 flex shrink-0 border-b border-border bg-background">
                <Tabs.Trigger value="info">{$_('basic-info')}</Tabs.Trigger>
                <Tabs.Trigger value="points">{$_('composer-points')}<span class="count">{stops.length}</span></Tabs.Trigger>
            </Tabs.List>
            <div class="metric-section" class:show-points={tab === 'points'}><DetailStats {trail} {track} {profile} /></div>
            <Tabs.Content value="info" class="info">
                {#if duration || tags.length}
                    <div class="mb-5 flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
                        {#if duration}<span class="mr-auto inline-flex items-center gap-1.5"><Clock size={15} />{$_('publishing-recorded-duration')} · {formatTimeHHMM(duration)}</span>{/if}
                        {#each tags as tag}<span class="rounded-md bg-muted px-2 py-1 text-xs wrap-anywhere">#{tag}</span>{/each}
                    </div>
                {/if}
                {#if publication && article}
                    {#if article.summary || article.blocks.length || article.coverAssetId}
                        <h2 class="mb-3 font-semibold">{$_('detail-intro')}</h2>
                        <ArticleRenderer document={article} assets={publication.assets} {name} showTitle={false} showCoverPlaceholder={false} />
                    {/if}
                {:else}
                    <h2 class="mb-3 font-semibold">{$_('detail-intro')}</h2>
                    <LegacyArticle {trail} />
                {/if}
            </Tabs.Content>
            <Tabs.Content value="points">
                <StopList {stops} {selected} onselect={locate} legacy={!publication} canLocate={!!track} />
            </Tabs.Content>
        </Tabs.Root>
    </aside>
</main>

<style>
    .trail-detail {
        --panel-gutter: clamp(1.25rem, 1.8vw, 2rem);
        flex: 1; min-height: 0;
        display: grid; grid-template-columns: minmax(0, 1fr) clamp(21rem, 25%, 31rem);
        grid-template-rows: auto minmax(0, 1fr);
    }
    header { grid-column: 1 / -1; display: flex; align-items: center; justify-content: space-between; gap: 1rem;
        padding: .65rem 1.5rem .65rem 1rem; border-bottom: 1px solid rgb(var(--separator)); }
    .title { display: flex; align-items: center; flex: 1; min-width: 0; gap: .85rem; padding-left: 1.35rem; border-left: 1px solid rgb(var(--separator)); }
    .category { flex: none; font-size: .75rem; font-weight: 600; background: var(--brand-soft); color: var(--brand-ink); padding: .15rem .55rem; border-radius: .45rem; }
    .mobile-title { display: none; }
    .map-column { position: relative; min-width: 0; min-height: 0; }
    aside { overflow-y: auto; min-width: 0; border-left: 1px solid rgb(var(--separator)); overscroll-behavior-y: contain; }
    .author { padding: 1.6rem var(--panel-gutter) 1rem; display: flex; align-items: center; gap: .85rem; }
    .meta span { display: inline-flex; align-items: center; gap: .3rem; overflow-wrap: anywhere; }
    aside :global(.tabs) { padding-inline: var(--panel-gutter); gap: 1.9rem; }
    aside :global([role=tab]) { display: flex; align-items: center; gap: .45rem; min-height: 3.2rem; cursor: pointer;
        font-size: .92rem; font-weight: 550; color: var(--muted-text); border-bottom: 2px solid transparent; }
    aside :global([role=tab][aria-selected=true]) { color: rgb(var(--content)); border-color: rgb(var(--primary)); }
    .count { background: rgb(var(--input-background)); padding: .04rem .45rem; font-size: .75rem; border-radius: .5rem; }
    aside :global(.info) { margin: 0 var(--panel-gutter); padding: 1.2rem 0 2.5rem; border-top: 1px solid rgb(var(--separator)); }
    aside :global(article > p), aside :global(.prose) { font-size: .9rem; color: var(--muted-text); line-height: 1.85; }
    aside :global(article h2) { font-size: 1rem; }
    aside :global(article .grid) { grid-template-columns: 1fr; }
    @media (width >= 54rem) {
        .metric-section.show-points { display: none; }
    }
    @media (width < 54rem) {
        .trail-detail { --panel-gutter: 1.15rem; flex: none; display: block; }
        header { padding: .35rem .75rem .35rem .45rem; }
        .title { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); padding: 0; }
        .map-column { height: clamp(23rem, 57svh, 40rem); }
        aside { border: 0; overflow: visible; }
        .author { flex-direction: row-reverse; padding-block: 1.1rem; }
        .author .font-semibold { font-weight: 500; font-size: .8rem; }
        .mobile-title { display: block; }
        .metric-section { order: -1; }
        aside :global(.tabs) { border-top: 1px solid rgb(var(--separator)); }
        aside :global(.info) { border-top: none; }
    }
</style>
