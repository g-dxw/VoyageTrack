<script lang="ts">
    import ArrowLeft from "@lucide/svelte/icons/arrow-left";
    import { Button } from "#lib/components/ui/button/index.ts";
    import { Label } from "#lib/components/ui/label/index.ts";
    import { Textarea } from "#lib/components/ui/textarea/index.ts";
    import { Alert } from "#lib/components/ui/alert/index.ts";
    import * as Card from "#lib/components/ui/card/index.ts";
    import { invalidateAll } from "$app/navigation";
    import MetaTags from "#lib/components/base/meta_tags.svelte";
    import ArticleRenderer from "#lib/components/publishing/article_renderer.svelte";
    import StatusBadge from "#lib/components/operations/status_badge.svelte";
    import ReviewTrackPreview from "#lib/components/publishing/review_track_preview.svelte";
    import type { Review } from "#lib/models/operations.ts";
    import { decideReview, OperationsAPIError } from "#lib/util/operations_api.ts";
    import { publicationAssetURL } from "#lib/components/publishing/article_view.ts";
    import { _ } from "svelte-i18n";
    let { data } = $props();
    let decided = $state<Review | null>(null);
    const review = $derived(decided?.id === data.review.id ? decided : data.review);
    let reason = $state("");
    let working = $state<"approve" | "return" | null>(null);
    let errorKey = $state("");
    let conflict = $state(false);
    let successKey = $state("");
    $effect(() => {
        void data.review.id;
        reason = "";
        errorKey = "";
        conflict = false;
        successKey = "";
        decided = null;
    });
    async function decide(decision: "approve" | "return") {
        if (working || review.status !== "pending" || conflict) return;
        errorKey = "";
        successKey = "";
        if (decision === "return" && !reason.trim()) {
            errorKey = "publishing-return-reason-required";
            return;
        }
        working = decision;
        try {
            decided = await decideReview(review.id, {
                revision: review.revision,
                decision,
                ...(decision === "return" ? { reason: reason.trim() } : {}),
            });
            successKey = decision === "approve" ? "publishing-approve-success" : "publishing-return-success";
        } catch (cause) {
            conflict = cause instanceof OperationsAPIError && cause.status === 409;
            errorKey = conflict
                ? "publishing-review-conflict"
                : cause instanceof OperationsAPIError && cause.status === 403
                  ? "publishing-review-permission-error"
                  : cause instanceof OperationsAPIError && cause.status === 401
                    ? "publishing-review-session-error"
                    : "publishing-review-failed";
        } finally {
            working = null;
        }
    }
    async function reload() {
        working = "approve";
        try {
            await invalidateAll();
            conflict = false;
            errorKey = "";
        } catch {
            errorKey = "publishing-review-failed";
        } finally {
            working = null;
        }
    }
</script>

<MetaTags title={`${review.snapshot.name} | ${$_("publishing-review-title")} | VoyageTrack`} />
<Button href="/admin/reviews" variant="link" class="px-0"><ArrowLeft />{$_("publishing-back-to-reviews")}</Button>
<header class="space-y-3">
    <div class="flex flex-wrap items-center gap-3">
        <h1 class="text-3xl font-bold wrap-anywhere">{review.snapshot.name}</h1>
        <StatusBadge status={review.status} />
    </div>
    <p class="text-sm text-muted-foreground">
        {$_(review.snapshot.personal ? "publishing-member-source" : "publishing-operator-source")} ·
        {$_("publishing-submitted-by", { values: { name: review.ownerName } })} · {review.created
            .slice(0, 16)
            .replace("T", " ")} · {$_("publishing-revision", { values: { number: review.revision } })}
    </p>
    <Alert role="note">{$_("publishing-immutable-review-note")}</Alert>
</header>
<div class="grid min-w-0 gap-6 xl:grid-cols-[minmax(0,1fr)_19rem]">
    <Card.Root class="min-w-0 gap-8 p-4 sm:p-6">
        <ArticleRenderer
            document={review.snapshot.document}
            assets={review.snapshot.assets}
            name={review.snapshot.name}
            track={review.snapshot.track}
            showTitle={false}
        />
        {#if review.snapshot.track}<ReviewTrackPreview reviewId={review.id} document={review.snapshot.document} />{/if}
        {#if review.snapshot.assets.length}<details class="rounded-xl border border-border bg-card p-4">
                <summary class="min-h-6 cursor-pointer font-semibold">
                    {$_("publishing-all-submitted-assets", { values: { count: review.snapshot.assets.length } })}
                </summary>
                <ul class="mt-4 space-y-3">
                    {#each review.snapshot.assets as asset}<li
                            class="flex flex-wrap items-start justify-between gap-2 border-t border-border pt-3 text-sm"
                        >
                            <div class="min-w-0">
                                <p class="font-medium wrap-anywhere">{asset.title || asset.filename}</p>
                                <p class="text-muted-foreground">{$_(`publishing-category-${asset.category}`)}</p>
                                {#if asset.caption}<p class="mt-1 wrap-anywhere">
                                        {asset.caption}
                                    </p>{/if}{#if asset.waypoint}<p class="mt-1 text-muted-foreground wrap-anywhere">
                                        {$_("publishing-route-points")}: {asset.waypoint}
                                    </p>{/if}
                            </div>
                            {#if publicationAssetURL(asset)}<a
                                    href={publicationAssetURL(asset)}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    class="inline-flex min-h-11 shrink-0 items-center underline underline-offset-4"
                                >
                                    {$_("publishing-open-asset")}
                                </a>{/if}
                        </li>{/each}
                </ul>
            </details>{/if}
    </Card.Root>
    <aside class="min-w-0">
        <Card.Root class="p-5 xl:sticky xl:top-20">
            <h2 class="text-xl font-semibold">{$_("publishing-review-decision")}</h2>
            {#if successKey}<p role="status" class="rounded-lg border border-border bg-input-background p-3 text-sm">
                    {$_(successKey)}
                </p>{/if}
            {#if errorKey}<Alert variant="destructive" class="justify-items-start gap-3">
                    <p>{$_(errorKey)}</p>
                    {#if conflict}<Button variant="outline" disabled={!!working} onclick={reload}>
                            {$_("publishing-refresh-review")}
                        </Button>{/if}
                </Alert>{/if}
            {#if review.status === "pending"}<p class="text-sm text-muted-foreground">{$_("publishing-approve-effect")}</p>
                <div class="space-y-2">
                    <Label for="review-reason">{$_("publishing-return-reason")}</Label><Textarea
                        id="review-reason"
                        bind:value={reason}
                        maxlength={4000}
                        rows={5}
                        placeholder={$_("publishing-return-reason-placeholder")}
                        disabled={!!working}
                    />
                </div>
                <Button class="w-full" disabled={!!working || conflict} onclick={() => decide("approve")}>
                    {working === "approve" ? $_("publishing-review-saving") : $_("publishing-approve-and-publish")}
                </Button><Button
                    variant="outline"
                    class="w-full"
                    disabled={!!working || conflict}
                    onclick={() => decide("return")}
                >
                    {working === "return" ? $_("publishing-review-saving") : $_("publishing-return-for-changes")}
                </Button>{:else}<p class="text-sm text-muted-foreground">{$_("publishing-review-completed")}</p>
                {#if review.reason}<section class="rounded-lg bg-input-background p-3 text-sm">
                        <h3 class="font-semibold">{$_("publishing-return-reason")}</h3>
                        <p class="mt-2 whitespace-pre-wrap wrap-anywhere">{review.reason}</p>
                    </section>{/if}{#if review.reviewedAt}<p class="text-sm text-muted-foreground">
                        {review.reviewedAt.slice(0, 16).replace("T", " ")}
                    </p>{/if}{/if}
        </Card.Root>
    </aside>
</div>
