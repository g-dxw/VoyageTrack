<script lang="ts">
    import { afterNavigate, goto } from "$app/navigation";
    import { page } from "$app/state";
    import { _, locale } from "svelte-i18n";
    import { Collapsible } from "bits-ui";
    import ChevronDown from "@lucide/svelte/icons/chevron-down";
    import { displayCategoryName } from "#lib/util/category_util.ts";
    import { plazaFilters } from "#lib/models/site_settings.ts";
    import { normalizeTrailSearchFilterSections } from "#lib/models/trail_search_settings.ts";
    import MetaTags from "#lib/components/base/meta_tags.svelte";
    import Pagination from "#lib/components/base/pagination.svelte";
    import TrailCard from "#lib/components/publishing/trail_card.svelte";
    import PlazaRegionFilter from "#lib/components/publishing/plaza_region_filter.svelte";
    import { regionKeys } from "#lib/components/publishing/plaza_query.ts";
    import MapPin from "@lucide/svelte/icons/map-pin";
    import X from "@lucide/svelte/icons/x";
    import CoverCredits from "#lib/components/trail/cover/cover_credits.svelte";
    import { Button } from "#lib/components/ui/button/index.ts";
    import { Input } from "#lib/components/ui/input/index.ts";
    import { Label } from "#lib/components/ui/label/index.ts";
    import * as Sheet from "#lib/components/ui/sheet/index.ts";
    import * as NativeSelect from "#lib/components/ui/native-select/index.ts";
    import * as Empty from "#lib/components/ui/empty/index.ts";
    import Route from "@lucide/svelte/icons/route";
    import Search from "@lucide/svelte/icons/search";
    import SlidersHorizontal from "@lucide/svelte/icons/sliders-horizontal";
    import type { PageProps } from "./$types";

    let { data }: PageProps = $props();
    let filtersOpen = $state(false);
    let query = $derived(data.query.q);
    let sort = $derived(data.query.sort);
    const filterKeys = ["category", "difficulty", "distance"] as const;
    const placement = $derived(normalizeTrailSearchFilterSections(data.siteSettings.search));
    const common = $derived(filterKeys.filter((key) => placement[plazaFilters[key]] === "general"));
    const advanced = $derived(filterKeys.filter((key) => placement[plazaFilters[key]] === "advanced"));
    const region = $derived([...new Set(regionKeys.map(key => data.query.region[key]).filter(Boolean))].join(" · "));
    const filters = $derived(filterKeys.filter((key) => data.query[key]).length + (region ? 1 : 0));
    const filtered = $derived(filters > 0 || !!data.query.q || data.query.sort !== "-created");
    afterNavigate(() => (filtersOpen = false));
    function clearRegion() {
        const params = new URLSearchParams(page.url.search);
        for (const key of regionKeys) params.delete(key);
        params.delete("page");
        return params.size ? `/trails?${params}` : "/trails";
    }
    function paginate(next: number) {
        const url = new URL(page.url.href);
        url.searchParams.set("page", String(next));
        void goto(url, { reset: false });
    }
</script>

{#snippet field(key: (typeof filterKeys)[number])}
    <div class="space-y-2">
        {#if key === "category"}
            <Label for="trail-category">{$_("category")}</Label>
            <NativeSelect.Root id="trail-category" name="category" value={data.query.category} class="w-full">
                <NativeSelect.Option value="">{$_("publishing-all-categories")}</NativeSelect.Option>
                {#each data.categories as category (category.id)}<NativeSelect.Option value={category.id}>
                        {displayCategoryName(category, $locale, $_)}
                    </NativeSelect.Option>{/each}
            </NativeSelect.Root>
        {:else if key === "difficulty"}
            <Label for="trail-difficulty">{$_("difficulty")}</Label>
            <NativeSelect.Root id="trail-difficulty" name="difficulty" value={data.query.difficulty} class="w-full">
                <NativeSelect.Option value="">{$_("publishing-any-difficulty")}</NativeSelect.Option>
                {#each ["easy", "moderate", "difficult"] as difficulty}<NativeSelect.Option value={difficulty}>
                        {$_(difficulty)}
                    </NativeSelect.Option>{/each}
            </NativeSelect.Root>
        {:else if key === "distance"}
            <Label for="trail-distance">{$_("distance")}</Label>
            <NativeSelect.Root id="trail-distance" name="distance" value={data.query.distance} class="w-full">
                <NativeSelect.Option value="">{$_("publishing-any-distance")}</NativeSelect.Option>
                <NativeSelect.Option value="short">≤ 10 km</NativeSelect.Option>
                <NativeSelect.Option value="medium">10–20 km</NativeSelect.Option>
                <NativeSelect.Option value="long">&gt; 20 km</NativeSelect.Option>
            </NativeSelect.Root>
        {/if}
    </div>
{/snippet}

<MetaTags title={`${$_("publishing-plaza-title")} | VoyageTrack`} />
<main class="mx-auto w-full max-w-7xl space-y-6 px-4 py-8 sm:px-8 sm:py-10">
    <header class="space-y-2">
        <h1 class="text-3xl font-bold sm:text-4xl">{$_("publishing-plaza-title")}</h1>
        <p class="max-w-3xl text-muted-foreground">{$_("publishing-plaza-description")}</p>
    </header>
    <Sheet.Root bind:open={filtersOpen}>
        <form
            action="/trails"
            method="GET"
            role="search"
            aria-label={$_("publishing-filter-routes")}
            class="flex flex-wrap items-center gap-3"
        >
            <div class="relative min-w-0 flex-1 @2xl/public:basis-60">
                <Search class="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                    type="search"
                    name="q"
                    bind:value={query}
                    aria-label={$_("publishing-search-route")}
                    maxlength={200}
                    class="h-11 bg-muted pl-10"
                    placeholder={$_("publishing-search-placeholder")}
                />
            </div>
            {#each filterKeys as key}
                {#if data.query[key]}<input type="hidden" name={key} value={data.query[key]} />{/if}
            {/each}
            {#each regionKeys as key}
                {#if data.query.region[key]}<input type="hidden" name={key} value={data.query.region[key]} />{/if}
            {/each}
            <Button class="h-11 px-6" type="submit">{$_("publishing-search")}</Button>
            <div class="flex w-full items-center gap-3 @2xl/public:w-auto">
                <Sheet.Trigger>
                    {#snippet child({ props })}
                        <Button {...props} variant={filters ? "secondary" : "outline"} class="h-11 flex-1 px-4 @2xl/public:flex-none">
                            <SlidersHorizontal />{filters
                                ? $_("publishing-filters-count", { values: { count: filters } })
                                : $_("publishing-filters")}
                        </Button>
                    {/snippet}
                </Sheet.Trigger>

                <NativeSelect.Root
                    name="sort"
                    bind:value={sort}
                    aria-label={$_("publishing-sort")}
                    onchange={(event) => event.currentTarget.form?.requestSubmit()}
                    class="min-w-36 flex-1 @2xl/public:w-44 @2xl/public:flex-none [&>select]:h-11"
                >
                    <NativeSelect.Option value="-created">{$_("publishing-sort-newest")}</NativeSelect.Option>
                    <NativeSelect.Option value="name">{$_("publishing-sort-name")}</NativeSelect.Option>
                    <NativeSelect.Option value="distance">{$_("publishing-sort-shortest")}</NativeSelect.Option>
                    <NativeSelect.Option value="-distance">{$_("publishing-sort-longest")}</NativeSelect.Option>
                </NativeSelect.Root>
            </div>
        </form>
        <Sheet.Content class="overflow-hidden p-5 sm:p-6">
            <Sheet.Header class="p-0 pr-8">
                <Sheet.Title>{$_("publishing-filter-routes")}</Sheet.Title>
                <Sheet.Description class="sr-only">{$_("publishing-plaza-description")}</Sheet.Description>
            </Sheet.Header>
            <form action="/trails" method="GET" class="flex min-h-0 flex-1 flex-col gap-5">
                <input type="hidden" name="q" value={query} />
                <input type="hidden" name="sort" value={sort} />
                <div class="-mx-2 min-h-0 flex-1 space-y-5 overflow-y-auto overscroll-contain px-2 pt-4 pb-2">
                    <PlazaRegionFilter regions={data.regions} selected={data.query.region} />
                    {#each common as key}{@render field(key)}{/each}
                    {#if advanced.length}
                        <Collapsible.Root open={!common.length || advanced.some((key) => !!data.query[key])}>
                            <Collapsible.Trigger
                                class="flex min-h-10 w-full items-center justify-between text-sm font-medium data-[state=open]:[&_svg]:rotate-180"
                            >
                                {$_("trail-search-more")}<ChevronDown class="size-4" />
                            </Collapsible.Trigger>
                            <Collapsible.Content forceMount class="space-y-5 pt-2 data-[state=closed]:hidden">
                                {#each advanced as key}{@render field(key)}{/each}
                            </Collapsible.Content>
                        </Collapsible.Root>
                    {/if}
                </div>
                <Sheet.Footer class="gap-2 p-0">
                    <Button type="submit" class="h-11">{$_("publishing-apply-filters")}</Button>
                    <Button href="/trails" variant="outline" class="h-11">{$_("publishing-clear-filters")}</Button>
                </Sheet.Footer>
            </form>
        </Sheet.Content>
    </Sheet.Root>
    <div class="flex min-h-9 flex-wrap items-center gap-3 text-sm">
        <p class="text-muted-foreground">{$_("publishing-results", { values: { count: data.trails.totalItems } })}</p>
        {#if region}
            <a class="inline-flex max-w-full items-center gap-1.5 rounded-full bg-muted px-3 py-1.5 text-xs font-medium hover:bg-accent" href={clearRegion()} aria-label="{$_('clear')} · {region}">
                <MapPin class="size-3.5 shrink-0" />{region}<X class="size-3.5 shrink-0" />
            </a>
        {/if}
        {#if filtered}<Button class="ml-auto" href="/trails" variant="link">{$_("publishing-clear-filters")}</Button>{/if}
    </div>
    {#if data.trails.items.length}
        <div class="grid gap-5 @2xl/public:grid-cols-2 @5xl/public:grid-cols-3">
            {#each data.trails.items as trail (trail.id)}<TrailCard {trail} />{/each}
        </div>
        <CoverCredits trails={data.trails.items} />
    {:else}
        <Empty.Root class="min-h-72 border border-border bg-muted/50">
            <Empty.Header>
                <Empty.Media variant="icon" class="size-12 bg-accent text-accent-foreground">
                    <Route class="size-6" />
                </Empty.Media>
                <h2 class="text-xl font-semibold">{$_("publishing-no-routes")}</h2>
                <Empty.Description>{$_("publishing-no-routes-description")}</Empty.Description>
            </Empty.Header>
            {#if !filtered}<Button href="/map" variant="outline">{$_("publishing-view-map")}</Button>{/if}
        </Empty.Root>
    {/if}
    <Pagination
        page={data.trails.page}
        perPage={data.trails.perPage}
        totalPages={data.trails.totalPages}
        onpagination={paginate}
    />
</main>
