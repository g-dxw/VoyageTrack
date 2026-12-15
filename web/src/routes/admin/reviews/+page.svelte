<script lang="ts">
    import { goto } from "$app/navigation";
    import { page } from "$app/state";
    import MetaTags from "#lib/components/base/meta_tags.svelte";
    import Pagination from "#lib/components/base/pagination.svelte";
    import ManagerShell from "#lib/components/publishing/manager_shell.svelte";
    import ReviewStatus from "#lib/components/publishing/review_status.svelte";
    import { formatDistance, formatElevation } from "#lib/util/format_util.ts";
    import { _ } from "svelte-i18n";
    let {data} = $props();
    const filters = [{value:"",key:"publishing-status-all"},{value:"pending",key:"publishing-status-pending"},{value:"approved",key:"publishing-status-approved"},{value:"returned",key:"publishing-status-returned"}];
    function pageURL(next:number) { const url = new URL(page.url.href); url.searchParams.set("page",String(next)); void goto(url,{reset: false}); }
    function date(value:string) { return value ? value.slice(0,16).replace("T"," ") : "—"; }
</script>
<MetaTags title={`${$_("publishing-review-title")} | VoyageTrack`} />
<ManagerShell><header class="space-y-2"><p class="text-sm text-content/60">VoyageTrack / {$_("publishing-manager-workspace")}</p><h1 class="text-3xl font-bold">{$_("publishing-review-title")}</h1><p class="max-w-3xl text-content/70">{$_("publishing-review-description")}</p></header>
    <nav class="flex gap-2 overflow-x-auto border-b border-input-border pb-3" aria-label={$_("publishing-review-filter")}>
        {#each filters as filter}<a href={filter.value ? `/admin/reviews?status=${filter.value}` : "/admin/reviews"} class="inline-flex min-h-11 shrink-0 items-center rounded-lg border border-input-border px-4 font-medium" class:bg-primary={(page.url.searchParams.get("status") || "") === filter.value} class:text-content-inverse={(page.url.searchParams.get("status") || "") === filter.value} aria-current={(page.url.searchParams.get("status") || "") === filter.value ? "page" : undefined}>{$_(filter.key)}</a>{/each}
    </nav>
    <p class="text-sm text-content/60">{$_("publishing-review-count",{values:{count:data.reviews.totalItems}})}</p>
    {#if data.reviews.items.length}<div class="space-y-3">{#each data.reviews.items as review (review.id)}<a href={`/admin/reviews/${review.id}`} class="block min-w-0 rounded-xl border border-input-border bg-background p-4 transition-colors hover:border-content focus-visible:outline-2 focus-visible:outline-offset-2"><div class="flex flex-wrap items-start justify-between gap-3"><div class="min-w-0 space-y-2"><div class="flex flex-wrap items-center gap-3"><h2 class="text-xl font-semibold wrap-anywhere">{review.snapshot.name}</h2><ReviewStatus status={review.status} /></div><p class="text-sm text-content/60">{$_("publishing-submitted-by",{values:{name:review.ownerName}})} · {date(review.created)} · {$_("publishing-revision",{values:{number:review.revision}})}</p><p class="line-clamp-2 text-sm text-content/70 wrap-anywhere">{review.snapshot.document.summary}</p></div><span class="inline-flex min-h-11 shrink-0 items-center font-medium underline underline-offset-4">{$_("publishing-review-open")} <i class="fa fa-arrow-right ml-2" aria-hidden="true"></i></span></div><dl class="mt-4 flex flex-wrap gap-x-6 gap-y-2 border-t border-input-border pt-3 text-sm"><div><dt class="inline text-content/60">{$_("distance")}</dt> <dd class="inline font-medium">{formatDistance(review.snapshot.track?.distance)}</dd></div><div><dt class="inline text-content/60">{$_("elevation-gain")}</dt> <dd class="inline font-medium">{formatElevation(review.snapshot.track?.elevation_gain)}</dd></div><div><dt class="inline text-content/60">{$_("publishing-assets")}</dt> <dd class="inline font-medium">{review.snapshot.assets.length}</dd></div></dl></a>{/each}</div>{:else}<section class="rounded-xl border border-dashed border-input-border p-12 text-center"><i class="fa fa-clipboard-check mb-4 text-3xl text-content/40" aria-hidden="true"></i><h2 class="text-xl font-semibold">{$_("publishing-no-reviews")}</h2><p class="mt-2 text-content/70">{$_("publishing-no-reviews-description")}</p></section>{/if}
    <Pagination page={data.reviews.page} perPage={data.reviews.perPage} totalPages={data.reviews.totalPages} onpagination={pageURL} />
</ManagerShell>
