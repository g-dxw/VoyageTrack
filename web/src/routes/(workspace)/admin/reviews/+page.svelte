<script lang="ts">
    import { goto } from "$app/navigation";
    import { page } from "$app/state";
    import { _ } from "svelte-i18n";
    import Inbox from "@lucide/svelte/icons/inbox";
    import ChevronRight from "@lucide/svelte/icons/chevron-right";
    import { Button } from "#lib/components/ui/button/index.ts";
    import * as Card from "#lib/components/ui/card/index.ts";
    import * as Table from "#lib/components/ui/table/index.ts";
    import * as Empty from "#lib/components/ui/empty/index.ts";
    import Pagination from "#lib/components/base/pagination.svelte";
    import StatusBadge from "#lib/components/operations/status_badge.svelte";
    import { formatDistance, formatElevation } from "#lib/util/format_util.ts";
    import type { PageProps } from "./$types";

    let { data }: PageProps = $props();
    const reviews = $derived(data.reviews);
    const current = $derived(page.url.searchParams.get("status") ?? "");
    function paginate(next: number) {
        const url = new URL(page.url.href);
        url.searchParams.set("page", String(next));
        void goto(url, { reset: false });
    }
</script>

<svelte:head><title>{$_("publishing-review-title")} · VoyageTrack</title></svelte:head>
<header class="space-y-2">
    <h1 class="text-3xl font-semibold tracking-tight">{$_("publishing-review-title")}</h1>
    <p class="text-sm text-muted-foreground">{$_("publishing-review-description")}</p>
</header>
<Card.Root class="gap-0 py-0">
    <nav class="flex flex-wrap items-center gap-1 p-3 sm:p-4" aria-label={$_("publishing-review-filter")}>
        {#each ["", "pending", "approved", "returned"] as value}
            <Button
                variant={current === value ? "secondary" : "ghost"}
                aria-current={current === value ? "page" : undefined}
                href={value ? `/admin/reviews?status=${value}` : "/admin/reviews"}
            >
                {$_(`publishing-status-${value || "all"}`)}
            </Button>
        {/each}
        <span class="ml-auto text-sm text-muted-foreground max-md:hidden">
            {$_("publishing-review-count", { values: { count: reviews.totalItems } })}
        </span>
    </nav>
    {#if reviews.items.length}
        <Table.Root class="table-fixed" aria-label={$_("publishing-review-title")}>
            <Table.Header class="border-y border-border bg-muted max-xl:sr-only">
                <Table.Row>
                    <Table.Head class="pl-5">{$_("operations-trail-name")}</Table.Head>
                    <Table.Head class="w-1/6">{$_("workspace-owner")}</Table.Head>
                    <Table.Head class="w-44">{$_("operations-status-filter")}</Table.Head>
                    <Table.Head class="w-40">{$_("workspace-submitted")}</Table.Head>
                    <Table.Head class="w-44 pr-5 text-right">{$_("workspace-action")}</Table.Head>
                </Table.Row>
            </Table.Header>
            <Table.Body class="max-xl:block">
                {#each reviews.items as review (review.id)}
                    {@const href = `/admin/reviews/${review.id}`}
                    <Table.Row
                        class="border-border max-xl:grid max-xl:grid-cols-[minmax(0,1fr)_auto] max-xl:items-center max-xl:gap-2 max-xl:border-t max-xl:border-b-0 max-xl:p-4"
                    >
                        <Table.Cell class="min-w-0 space-y-1 max-xl:p-0 xl:py-4 xl:pl-5">
                            <h2 class="truncate font-semibold">
                                <a {href} class="hover:text-accent-foreground" title={review.snapshot.name}>
                                    {review.snapshot.name}
                                </a>
                            </h2>
                            {#if review.snapshot.document.summary}<p
                                    class="truncate text-xs text-muted-foreground"
                                    title={review.snapshot.document.summary}
                                >
                                    {review.snapshot.document.summary}
                                </p>{/if}
                            <p class="truncate text-xs text-muted-foreground">
                                {$_("publishing-revision", { values: { number: review.revision } })}
                                {#if review.snapshot.track}
                                    · {formatDistance(review.snapshot.track.distance)} · ↑ {formatElevation(
                                        review.snapshot.track.elevation_gain
                                    )}{/if}
                            </p>
                        </Table.Cell>
                        <Table.Cell class="truncate text-muted-foreground max-xl:row-start-2 max-xl:p-0" title={review.ownerName}>
                            <p class="truncate">{review.ownerName}</p>
                            <p class="text-xs">{$_(review.snapshot.personal ? "publishing-member-source" : "publishing-operator-source")}</p>
                        </Table.Cell>
                        <Table.Cell class="max-xl:justify-self-end max-xl:p-0">
                            <StatusBadge status={review.status} />
                        </Table.Cell>
                        <Table.Cell class="text-xs text-muted-foreground tabular-nums max-xl:row-start-3 max-xl:p-0">
                            {review.created.slice(0, 16).replace("T", " ")}
                        </Table.Cell>
                        <Table.Cell
                            class="text-right max-xl:col-start-2 max-xl:row-span-2 max-xl:row-start-2 max-xl:p-0 xl:pr-4"
                        >
                            <Button {href} variant="link" size="sm">{$_("publishing-review-open")}<ChevronRight /></Button>
                        </Table.Cell>
                    </Table.Row>
                {/each}
            </Table.Body>
        </Table.Root>
    {:else}
        <Empty.Root class="min-h-64 rounded-none border-t border-solid border-border">
            <Empty.Header>
                <Empty.Media variant="icon" class="size-12 bg-accent text-accent-foreground">
                    <Inbox class="size-6" />
                </Empty.Media>
                <Empty.Title>{$_("publishing-no-reviews")}</Empty.Title>
                <Empty.Description>{$_("publishing-no-reviews-description")}</Empty.Description>
            </Empty.Header>
        </Empty.Root>
    {/if}
    {#if reviews.totalPages > 1}
        <div class="border-t border-border px-4 py-3">
            <Pagination
                page={reviews.page}
                totalPages={reviews.totalPages}
                perPage={reviews.perPage}
                onpagination={paginate}
            />
        </div>
    {/if}
</Card.Root>
