<script lang="ts">
    import { goto, replaceState } from "$app/navigation";
    import { page } from "$app/state";
    import List from "@lucide/svelte/icons/list";
    import MapIcon from "@lucide/svelte/icons/map";
    import { Button } from "#lib/components/ui/button/index.ts";
    import { DEFAULT_MAP_CENTER, DEFAULT_MAP_ZOOM } from "#lib/config/map.ts";
    import Search, {
        type SearchItem,
    } from "#lib/components/base/search.svelte";
    import type { SelectItem } from "#lib/components/base/select.svelte";
    import Select from "#lib/components/base/select.svelte";
    import SkeletonCard from "#lib/components/base/skeleton_card.svelte";
    import EmptyStateSearch from "#lib/components/empty_states/empty_state_search.svelte";
    import MapWithElevationMaplibre from "#lib/components/trail/map_with_elevation_maplibre.svelte";
    import TrailCard from "#lib/components/publishing/trail_card.svelte";
    import CoverCredits from "#lib/components/trail/cover/cover_credits.svelte";
    import { publicMapFilter } from "#lib/components/publishing/plaza_query.ts";
    import TrailFilterPanel from "#lib/components/trail/trail_filter_panel.svelte";
    import {
        defaultTrailSearchAttributes,
        type Trail,
        type TrailBoundingBox,
        type TrailFilter,
        type TrailSearchResult,
    } from "#lib/models/trail.ts";
    import { categories } from "#lib/stores/category_store.ts";
    import {
        searchMulti,
        type LocationSearchResult,
    } from "#lib/stores/search_store.ts";
    import { trails_search_filter, trails_search_map_data } from "#lib/stores/trail_store.ts";
    import { getIconForLocation } from "#lib/util/icon_util.ts";
    import type { Snapshot } from "@sveltejs/kit";
    import type { FeatureCollection } from "geojson";
    import * as M from "maplibre-gl";
    import { _ } from "svelte-i18n";
    import { slide } from "svelte/transition";
    import { onDestroy, untrack } from "svelte";

    let trails: Trail[] = $state([]);
    let mapTrails: Trail[] = $state([]);
    let clusters: FeatureCollection | undefined = $state();

    let map: M.Map | undefined = $state();
    let mapWithElevation: MapWithElevationMaplibre | undefined = $state();
    let searchDropdownItems: SearchItem[] = $state([]);

    let showFilter: boolean = $state(false);
    let showMap: boolean = $state(true);
    let availableWidth = $state(0);
    const split = $derived(availableWidth >= 768);

    let filter: TrailFilter = $state(untrack(() => publicMapFilter(page.data.filter)));
    const maxBoundingBox: TrailBoundingBox = page.data.boundingBox;
    const settings = $derived(page.data.siteSettings.map);

    let mapError = $state(false);
    let searchError = $state(false);
    let loading: boolean = $state(true);
    let loadingNextPage: boolean = false;

    let pagination = {
        page: 1,
        totalPages: 1,
    };
    let searchRequestId = 0;

    const sortOptions: SelectItem[] = [
        { text: $_("name"), value: "name" },
        { text: $_("distance"), value: "distance" },
        { text: $_("duration"), value: "duration" },
        { text: $_("difficulty"), value: "difficulty" },
        { text: $_("elevation-gain"), value: "elevation_gain" },
        { text: $_("elevation-loss"), value: "elevation_loss" },
        { text: $_("creation-date"), value: "created" },
        { text: $_("date"), value: "date" },
    ];

    export const snapshot: Snapshot<TrailFilter> = {
        capture: () => filter,
        restore: (value) => {
            filter = publicMapFilter(value);
            handleFilterUpdate();
        },
    };

    async function search(q: string) {
        try {
        const r = await searchMulti({
            queries: [
                {
                    indexUid: "trails",
                    attributesToRetrieve: defaultTrailSearchAttributes,
                    q: q,
                    filter: "public = true",
                    limit: 3,
                },
                {
                    indexUid: "locations",
                    q: q,
                    limit: 3,
                },
            ],
        });

        const trailItems = (r[0]?.hits || []).map((t: TrailSearchResult) => ({
            text: t.name,
            description: `${$_("trail", { values: { n: 1 } })}${t.location.length ? ", " + t.location : ""}`,
            value: `@${t.author_name}${t.domain ? `@${t.domain}` : ""}/${t.id}`,
            icon: "route",
        }));
        const cityItems = (r[1]?.hits || []).map((c: LocationSearchResult) => ({
            text: c.name,
            description: c.description,
            value: c,
            icon: getIconForLocation(c),
        }));

        searchDropdownItems = [...trailItems, ...cityItems];
        } catch { searchDropdownItems = []; searchError = true; }
    }

    function handleSearchClick(item: SearchItem) {
        if (item.icon == "route") {
            goto(`/map/trail/${item.value}`);
        } else {
            map?.setCenter([item.value.lon, item.value.lat]);
            map?.setZoom(14);
        }
    }

    async function searchTrails(
        northEast: M.LngLat,
        southWest: M.LngLat,
        reset: boolean = true,
        loadMapData: boolean = true,
    ) {
        const requestId =
            reset || loadMapData ? ++searchRequestId : searchRequestId;

        if (reset) {
            pagination.page = 1;
            loading = true;
        }

        searchError = false;
        try {
            const query = publicMapFilter(filter);
            const [result, mapData] = await Promise.all([
                trails_search_filter(query, pagination.page, 50, fetch, { northEast, southWest }),
                loadMapData ? trails_search_map_data(northEast, southWest, query, map?.getZoom()) : undefined,
            ]);
            if (requestId !== searchRequestId) return false;

            pagination.totalPages = result.totalPages;
            const visible = result.items.filter(trail => trail.public === true);
            trails = reset ? visible : [...trails, ...visible];
            if (mapData) {
                mapTrails = mapData.mapTrails.filter(trail => trail.public === true);
                clusters = mapData.clusters;
            }
            loading = false;
            return true;
        } catch {
            if (requestId === searchRequestId) { searchError = true; loading = false; }
            return false;
        }
    }

    function handleTrailCardMouseEnter(trail: Trail) {
        mapWithElevation?.highlightCluster(trail);
    }

    function handleTrailCardMouseLeave(trail: Trail) {
        mapWithElevation?.unHighlightCluster();
    }

    function setSort() {
        if (!filter) {
            return;
        }
        localStorage.setItem("sort", filter.sort);
        handleFilterUpdate();
    }

    function setSortOrder() {
        if (!filter) {
            return;
        }
        if (filter.sortOrder === "+") {
            filter.sortOrder = "-";
        } else {
            filter.sortOrder = "+";
        }
        localStorage.setItem("sort_order", filter.sortOrder);
        handleFilterUpdate();
    }

    async function handleFilterUpdate() {
        filter = publicMapFilter(filter);
        if (!map) {
            return;
        }
        const bounds = map.getBounds();
        await searchTrails(bounds.getNorthEast(), bounds.getSouthWest());
    }

    let moveTimeout: ReturnType<typeof setTimeout> | undefined;
    onDestroy(() => {
        clearTimeout(moveTimeout);
        // A late area search must not rewrite the next page's URL.
        searchRequestId += 1;
    });

    function handleMapMove() {
        if (!map) {
            return;
        }

        if (moveTimeout) {
            clearTimeout(moveTimeout);
        }
        moveTimeout = setTimeout(async () => {
            if (!map) return;
            const bounds = map.getBounds();
            const west = bounds.getWest();
            const east = bounds.getEast();
            const north = bounds.getNorth();
            const south = bounds.getSouth();

            let normalizedSW: M.LngLat;
            let normalizedNE: M.LngLat;

            if (east - west >= 360) {
                // Global view
                normalizedSW = new M.LngLat(-180, south);
                normalizedNE = new M.LngLat(180, north);
            } else {
                // Handle wrap-around
                normalizedSW = new M.LngLat(
                    ((((west + 180) % 360) + 360) % 360) - 180,
                    south,
                );
                normalizedNE = new M.LngLat(
                    ((((east + 180) % 360) + 360) % 360) - 180,
                    north,
                );
            }

            const applied = await searchTrails(normalizedNE, normalizedSW);
            if (!applied) {
                return;
            }

            const url = new URL(page.url.href);
            url.searchParams.set("tl_lat", north.toString());
            url.searchParams.set("tl_lon", east.toString());
            url.searchParams.set("br_lat", south.toString());
            url.searchParams.set("br_lon", west.toString());

            // This is a camera update, not a new navigation or data load.
            if (url.pathname === "/map") replaceState(url, page.state);
        }, 200);
    }

    function handleMapInit() {
        mapError = false;
        if (
            page.url.searchParams.has("tl_lat") &&
            page.url.searchParams.has("tl_lon") &&
            page.url.searchParams.has("br_lat") &&
            page.url.searchParams.has("br_lon")
        ) {
            const boundingBox: M.LngLatBoundsLike = [
                [
                    parseFloat(page.url.searchParams.get("br_lon")!),
                    parseFloat(page.url.searchParams.get("tl_lat")!),
                ],
                [
                    parseFloat(page.url.searchParams.get("tl_lon")!),
                    parseFloat(page.url.searchParams.get("br_lat")!),
                ],
            ];
            map?.fitBounds(boundingBox, { animate: false });
        } else if (
            page.url.searchParams.has("lat") &&
            page.url.searchParams.has("lon")
        ) {
            const lat = page.url.searchParams.get("lat");
            const lon = page.url.searchParams.get("lon");
            map?.setZoom(14);
            map?.setCenter([parseFloat(lon!), parseFloat(lat!)]);
        } else if (
            settings &&
            settings.mapFocus == "trails" &&
            (maxBoundingBox.has_trails ??
                (maxBoundingBox.min_lon != 0 ||
                    maxBoundingBox.max_lat != 0 ||
                    maxBoundingBox.max_lon != 0 ||
                    maxBoundingBox.min_lat != 0))
        ) {
            if (
                maxBoundingBox.min_lon == maxBoundingBox.max_lon &&
                maxBoundingBox.min_lat == maxBoundingBox.max_lat
            ) {
                map?.setZoom(12);
                map?.setCenter([
                    maxBoundingBox.min_lon,
                    maxBoundingBox.min_lat,
                ]);
            } else {
                const boundingBox: M.LngLatBoundsLike = [
                    [maxBoundingBox.min_lon, maxBoundingBox.max_lat],
                    [maxBoundingBox.max_lon, maxBoundingBox.min_lat],
                ];
                map?.fitBounds(boundingBox, { animate: false, padding: 32 });
            }
        } else if (
            settings &&
            settings.mapFocus == "location" &&
            settings.location
        ) {
            map?.setZoom(12);
            map?.setCenter([settings.location.lon, settings.location.lat]);
        } else {
            map?.setZoom(DEFAULT_MAP_ZOOM);
            map?.setCenter(DEFAULT_MAP_CENTER);
        }
    }

    async function onListScroll(e: Event) {
        const container = e.target as HTMLDivElement;
        const scrollTop = container.scrollTop;
        const scrollHeight = container.scrollHeight;
        const clientHeight = container.clientHeight;

        if (
            scrollTop + clientHeight >= scrollHeight * 0.8 &&
            pagination.page < pagination.totalPages &&
            !loading &&
            !loadingNextPage
        ) {
            loadingNextPage = true;
            await loadNextPage();
            loadingNextPage = false;
        }
    }

    async function loadNextPage() {
        if (!map) {
            return;
        }
        const requestId = searchRequestId;
        pagination.page += 1;
        const bounds = map.getBounds();
        const applied = await searchTrails(bounds.getNorthEast(), bounds.getSouthWest(), false, false);
        if (!applied && requestId === searchRequestId) pagination.page -= 1;
    }
</script>

<svelte:head>
    <title>{$_("map")} | VoyageTrack</title>
</svelte:head>
<main class="public-map-page grid grid-cols-1" bind:clientWidth={availableWidth} class:split>
    <div
        id="trail-list"
        class="flex flex-col items-stretch gap-3 px-3 md:px-5 overflow-y-scroll"
        onscroll={onListScroll}
    >
        <div class="sticky top-0 z-10 bg-background pb-2">
            <div class="flex items-center justify-between gap-2 py-3"><h1 class="text-xl font-semibold">{$_("publishing-public-map")}</h1><a href="/trails" class="inline-flex min-h-11 items-center text-sm underline underline-offset-4">{$_("publishing-plaza-title")}</a></div>
            <div class="flex items-center gap-2 md:gap-4">
                <Search
                    extraClasses="w-full"
                    onupdate={search}
                    onclick={handleSearchClick}
                    placeholder="{$_('search-for-trails-places')}..."
                    items={searchDropdownItems}
                ></Search>
                {#if !split}
                    <Button variant="ghost" size="icon" class="size-11 @3xl/public:hidden" aria-label={$_("toggle-map")}
                        aria-pressed={showMap} aria-controls="trail-map" onclick={() => (showMap = !showMap)}>
                        {#if showMap}<List />{:else}<MapIcon />{/if}
                    </Button>
                {/if}
            </div>
            <div class="flex items-center gap-2 mt-2 mb-2">
                <Select
                    bind:value={filter.sort}
                    items={sortOptions}
                    onchange={setSort}
                ></Select>
                <button
                    aria-label={$_("change-sort-order")}
                    id="sort-order-btn"
                    class="btn-icon"
                    class:rotated={filter.sortOrder == "-"}
                    onclick={() => setSortOrder()}
                    ><i class="fa fa-arrow-up"></i></button
                >
                <div class="basis-full"></div>
                <button
                    aria-label={$_("open-filter")}
                    class="btn-icon"
                    onclick={() => (showFilter = !showFilter)}
                    ><i class="fa fa-sliders"></i></button
                >
            </div>
            {#if showFilter}
                <div in:slide out:slide>
                    <TrailFilterPanel
                        categories={$categories}
                        showTrailSearch={false}
                        showCitySearch={false}
                        publicOnly={true}
                        bind:filter
                        onupdate={handleFilterUpdate}
                    ></TrailFilterPanel>
                </div>
            {/if}
        </div>

        {#if searchError}<div role="alert" class="rounded-lg border border-input-border p-3 text-sm"><p>{$_("publishing-map-search-failed")}</p><button class="btn-secondary mt-3 min-h-11" onclick={handleFilterUpdate}>{$_("publishing-retry")}</button></div>{/if}
        {#if !showFilter && (!showMap || split)}
            {#if loading}
                {#each { length: 4 } as _, index}
                    <SkeletonCard></SkeletonCard>
                {/each}
            {:else}
                {#if trails.length == 0 && !searchError}
                    <EmptyStateSearch></EmptyStateSearch>
                {/if}
                {@const visibleTrails = trails.filter(t => t.name !== "")}
                {#each visibleTrails as trail}
                    <TrailCard {trail} />
                {/each}
                <CoverCredits trails={visibleTrails} />
            {/if}
        {/if}
    </div>
    <div
        id="trail-map"
        class:hidden={!showMap && !split}
        class="relative"
    >
        {#if mapError}<div class="absolute inset-x-3 top-3 z-20 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-input-border bg-background p-3 text-sm" role="status"><p>{$_("publishing-map-load-notice")}</p><button class="btn-secondary min-h-11" onclick={() => window.location.reload()}>{$_("publishing-retry-map")}</button></div>{/if}
        <MapWithElevationMaplibre
            onmoveend={handleMapMove}
            oninit={handleMapInit}
            onmaperror={() => mapError = true}
            trails={mapTrails}
            serverClusters={clusters}
            showElevation={false}
            showTerrain={true}
            showInfoPopup={true}
            activeTrail={-1}
            fitBounds="off"
            clusterTrails={true}
            bind:map

            bind:this={mapWithElevation}
        ></MapWithElevationMaplibre>
    </div>
</main>

<style>
    .public-map-page {
        height: calc(100dvh - var(--app-header-height));
        min-height: 0;
        grid-template-rows: auto minmax(0, 1fr);
    }
    #trail-list { min-height: 0; min-width: 0; max-height: 100%; }
    #trail-map { height: 100%; min-height: 0; min-width: 0; }
    .public-map-page.split {
        grid-template-columns: clamp(20rem, 39%, 25rem) minmax(0, 1fr);
        grid-template-rows: minmax(0, 1fr);
    }
    .split #trail-list { height: 100%; }

    #sort-order-btn {
        transition: transform 0.5s ease;
    }
    :global(.rotated) {
        transform: rotate(180deg);
    }
</style>
