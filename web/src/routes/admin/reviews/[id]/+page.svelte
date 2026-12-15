<script lang="ts">
    import { invalidateAll } from "$app/navigation";
    import MetaTags from "#lib/components/base/meta_tags.svelte";
    import ArticleRenderer from "#lib/components/publishing/article_renderer.svelte";
    import ManagerShell from "#lib/components/publishing/manager_shell.svelte";
    import ReviewStatus from "#lib/components/publishing/review_status.svelte";
    import ReviewTrackPreview from "#lib/components/publishing/review_track_preview.svelte";
    import type { Review } from "#lib/models/operations.ts";
    import { decideReview, OperationsAPIError } from "#lib/util/operations_api.ts";
    import { publicationAssetURL } from "#lib/components/publishing/article_view.ts";
    import { _ } from "svelte-i18n";
    let {data} = $props();
    let decided = $state<Review | null>(null);
    const review = $derived(decided?.id === data.review.id ? decided : data.review);
    let reason = $state("");
    let working = $state<"approve"|"return"|null>(null);
    let errorKey = $state("");
    let conflict = $state(false);
    let successKey = $state("");
    $effect(() => { void data.review.id; reason = ""; errorKey = ""; conflict = false; successKey = ""; decided = null; });
    async function decide(decision:"approve"|"return") {
        if (working || review.status !== "pending" || conflict) return;
        errorKey = ""; successKey = "";
        if (decision === "return" && !reason.trim()) { errorKey = "publishing-return-reason-required"; return; }
        working = decision;
        try { decided = await decideReview(review.id,{revision:review.revision,decision,...(decision === "return" ? {reason:reason.trim()} : {})}); successKey = decision === "approve" ? "publishing-approve-success" : "publishing-return-success"; }
        catch (cause) { conflict = cause instanceof OperationsAPIError && cause.status === 409; errorKey = conflict ? "publishing-review-conflict" : cause instanceof OperationsAPIError && cause.status === 403 ? "publishing-review-permission-error" : cause instanceof OperationsAPIError && cause.status === 401 ? "publishing-review-session-error" : "publishing-review-failed"; }
        finally { working = null; }
    }
    async function reload() { working = "approve"; try { await invalidateAll(); conflict = false; errorKey = ""; } catch { errorKey = "publishing-review-failed"; } finally { working = null; } }
</script>
<MetaTags title={`${review.snapshot.name} | ${$_("publishing-review-title")} | VoyageTrack`} />
<ManagerShell><a href="/admin/reviews" class="inline-flex min-h-11 items-center gap-2 text-sm font-medium underline underline-offset-4"><i class="fa fa-arrow-left" aria-hidden="true"></i>{$_("publishing-back-to-reviews")}</a>
    <header class="space-y-3"><div class="flex flex-wrap items-center gap-3"><h1 class="text-3xl font-bold wrap-anywhere">{review.snapshot.name}</h1><ReviewStatus status={review.status} /></div><p class="text-sm text-content/60">{$_("publishing-submitted-by",{values:{name:review.ownerName}})} · {review.created.slice(0,16).replace("T"," ")} · {$_("publishing-revision",{values:{number:review.revision}})}</p><p class="rounded-lg border border-input-border bg-input-background p-3 text-sm">{$_("publishing-immutable-review-note")}</p></header>
    <div class="grid min-w-0 gap-6 xl:grid-cols-[minmax(0,1fr)_19rem]"><div class="min-w-0 space-y-8"><ArticleRenderer document={review.snapshot.document} assets={review.snapshot.assets} name={review.snapshot.name} track={review.snapshot.track} showTitle={false} />
        {#if review.snapshot.track}<ReviewTrackPreview reviewId={review.id} document={review.snapshot.document} />{/if}
        {#if review.snapshot.assets.length}<details class="rounded-xl border border-input-border p-4"><summary class="min-h-6 cursor-pointer font-semibold">{$_("publishing-all-submitted-assets",{values:{count:review.snapshot.assets.length}})}</summary><ul class="mt-4 space-y-3">{#each review.snapshot.assets as asset}<li class="flex flex-wrap items-start justify-between gap-2 border-t border-input-border pt-3 text-sm"><div class="min-w-0"><p class="font-medium wrap-anywhere">{asset.title || asset.filename}</p><p class="text-content/60">{$_(`publishing-category-${asset.category}`)}</p>{#if asset.caption}<p class="mt-1 wrap-anywhere">{asset.caption}</p>{/if}{#if asset.waypoint}<p class="mt-1 text-content/60 wrap-anywhere">{$_("publishing-route-points")}: {asset.waypoint}</p>{/if}</div>{#if publicationAssetURL(asset)}<a href={publicationAssetURL(asset)} target="_blank" rel="noopener noreferrer" class="inline-flex min-h-11 shrink-0 items-center underline underline-offset-4">{$_("publishing-open-asset")}</a>{/if}</li>{/each}</ul></details>{/if}
    </div><aside class="min-w-0"><section class="space-y-4 rounded-xl border border-input-border bg-background p-4 xl:sticky xl:top-6"><h2 class="text-xl font-semibold">{$_("publishing-review-decision")}</h2>
        {#if successKey}<p role="status" class="rounded-lg border border-input-border bg-input-background p-3 text-sm">{$_(successKey)}</p>{/if}
        {#if errorKey}<div role="alert" class="space-y-3 rounded-lg border border-red-500/40 p-3 text-sm"><p>{$_(errorKey)}</p>{#if conflict}<button class="btn-secondary min-h-11" disabled={!!working} onclick={reload}>{$_("publishing-refresh-review")}</button>{/if}</div>{/if}
        {#if review.status === "pending"}<p class="text-sm text-content/70">{$_("publishing-approve-effect")}</p><label class="block space-y-2 text-sm font-medium"><span>{$_("publishing-return-reason")}</span><textarea bind:value={reason} maxlength="4000" rows="5" class="w-full resize-y rounded-lg border border-input-border bg-background p-3 font-normal" placeholder={$_("publishing-return-reason-placeholder")} disabled={!!working}></textarea></label><button class="btn-primary w-full min-h-11" disabled={!!working || conflict} onclick={() => decide("approve")}>{working === "approve" ? $_("publishing-review-saving") : $_("publishing-approve-and-publish")}</button><button class="btn-secondary w-full min-h-11" disabled={!!working || conflict} onclick={() => decide("return")}>{working === "return" ? $_("publishing-review-saving") : $_("publishing-return-for-changes")}</button>{:else}<p class="text-sm text-content/70">{$_("publishing-review-completed")}</p>{#if review.reason}<section class="rounded-lg bg-input-background p-3 text-sm"><h3 class="font-semibold">{$_("publishing-return-reason")}</h3><p class="mt-2 whitespace-pre-wrap wrap-anywhere">{review.reason}</p></section>{/if}{#if review.reviewedAt}<p class="text-sm text-content/60">{review.reviewedAt.slice(0,16).replace("T"," ")}</p>{/if}{/if}
    </section></aside></div>
</ManagerShell>
