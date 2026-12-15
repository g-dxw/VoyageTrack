<script lang="ts">
    import { goto } from "$app/navigation";
    import { page } from "$app/state";
    import MetaTags from "#lib/components/base/meta_tags.svelte";
    import Pagination from "#lib/components/base/pagination.svelte";
    import TrailCard from "#lib/components/publishing/trail_card.svelte";
    import { _ } from "svelte-i18n";
    let { data } = $props();
    function paginate(next: number) { const url = new URL(page.url.href); url.searchParams.set("page", String(next)); void goto(url, { reset: false }); }
</script>
<MetaTags title={`${$_("publishing-plaza-title")} | VoyageTrack`} />
<main class="mx-auto w-full max-w-7xl space-y-6 px-4 py-8 sm:px-8 sm:py-10">
    <header class="space-y-2"><p class="text-sm font-medium uppercase tracking-widest text-content/60">VoyageTrack / {$_("publishing-explore")}</p><h1 class="text-3xl font-bold sm:text-4xl">{$_("publishing-plaza-title")}</h1><p class="max-w-3xl text-content/70">{$_("publishing-plaza-description")}</p></header>
    <form action="/trails" method="GET" class="grid gap-3 rounded-xl border border-input-border bg-background p-4 md:grid-cols-2 xl:grid-cols-[2fr_1fr_1fr_1fr_1fr_auto]" aria-label={$_("publishing-filter-routes")}>
        <label class="min-w-0 space-y-1 text-sm"><span>{$_("publishing-search-route")}</span><input type="search" name="q" value={data.query.q} maxlength="200" class="w-full min-h-11 rounded-lg border border-input-border bg-background px-3" placeholder={$_("publishing-search-placeholder")} /></label>
        <label class="min-w-0 space-y-1 text-sm"><span>{$_("category")}</span><select name="category" value={data.query.category} class="w-full min-h-11 rounded-lg border border-input-border bg-background px-3"><option value="">{$_("publishing-all-categories")}</option>{#each data.categories as category}<option value={category.id}>{category.name}</option>{/each}</select></label>
        <label class="min-w-0 space-y-1 text-sm"><span>{$_("difficulty")}</span><select name="difficulty" value={data.query.difficulty} class="w-full min-h-11 rounded-lg border border-input-border bg-background px-3"><option value="">{$_("publishing-any-difficulty")}</option>{#each ["easy", "moderate", "difficult"] as difficulty}<option value={difficulty}>{$_(difficulty)}</option>{/each}</select></label>
        <label class="min-w-0 space-y-1 text-sm"><span>{$_("distance")}</span><select name="distance" value={data.query.distance} class="w-full min-h-11 rounded-lg border border-input-border bg-background px-3"><option value="">{$_("publishing-any-distance")}</option><option value="short">≤ 10 km</option><option value="medium">10–20 km</option><option value="long">&gt; 20 km</option></select></label>
        <label class="min-w-0 space-y-1 text-sm"><span>{$_("publishing-sort")}</span><select name="sort" value={data.query.sort} class="w-full min-h-11 rounded-lg border border-input-border bg-background px-3"><option value="-created">{$_("publishing-sort-newest")}</option><option value="name">{$_("publishing-sort-name")}</option><option value="distance">{$_("publishing-sort-shortest")}</option><option value="-distance">{$_("publishing-sort-longest")}</option></select></label>
        <button class="btn-primary min-h-11 self-end" type="submit">{$_("publishing-search")}</button>
    </form>
    <div class="flex flex-wrap items-center justify-between gap-3 text-sm"><p class="text-content/70">{$_("publishing-results", {values:{count:data.trails.totalItems}})}</p>{#if data.query.q || data.query.category || data.query.difficulty || data.query.distance}<a href="/trails" class="min-h-11 inline-flex items-center underline underline-offset-4">{$_("publishing-clear-filters")}</a>{/if}</div>
    {#if data.trails.items.length}<div class="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">{#each data.trails.items as trail (trail.id)}<TrailCard {trail} />{/each}</div>{:else}<section class="rounded-xl border border-dashed border-input-border p-12 text-center"><i class="fa fa-route mb-4 text-3xl text-content/40" aria-hidden="true"></i><h2 class="text-xl font-semibold">{$_("publishing-no-routes")}</h2><p class="mt-2 text-content/70">{$_("publishing-no-routes-description")}</p><a href="/trails" class="btn-secondary mt-5 inline-flex min-h-11 items-center">{$_("publishing-clear-filters")}</a></section>{/if}
    <Pagination page={data.trails.page} perPage={data.trails.perPage} totalPages={data.trails.totalPages} onpagination={paginate} />
</main>
