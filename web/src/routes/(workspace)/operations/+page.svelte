<script lang="ts">
    import { page } from "$app/state";
    import { goto } from "$app/navigation";
    import { _ } from "svelte-i18n";
    import Upload from "@lucide/svelte/icons/upload";
    import Search from "@lucide/svelte/icons/search";
    import Mountain from "@lucide/svelte/icons/mountain-snow";
    import { Button } from "#lib/components/ui/button/index.ts";
    import { Input } from "#lib/components/ui/input/index.ts";
    import { Label } from "#lib/components/ui/label/index.ts";
    import * as NativeSelect from "#lib/components/ui/native-select/index.ts";
    import * as Card from "#lib/components/ui/card/index.ts";
    import * as Table from "#lib/components/ui/table/index.ts";
    import * as Empty from "#lib/components/ui/empty/index.ts";
    import Pagination from "#lib/components/base/pagination.svelte";
    import StatusBadge from "#lib/components/operations/status_badge.svelte";
    import type { PageProps } from "./$types";

    let { data }: PageProps = $props();
    const drafts = $derived(data.drafts);
    const mediaMode = $derived(page.url.searchParams.get("mode") === "media");
    const reset = $derived(mediaMode ? "/operations?mode=media" : "/operations");
    const query = $derived(page.url.searchParams.get("q") ?? "");
    const status = $derived(page.url.searchParams.get("status") ?? "");
    const title = $derived(mediaMode ? $_("operations-media-library") : $_("workspace-trails"));
    const statuses = ["draft", "pending", "returned", "published"] as const;
    let failedImages = $state<Record<string, boolean>>({});
    function paginate(next: number) {
        const url = new URL(page.url.href);
        url.searchParams.set("page", String(next));
        void goto(url, { reset: false });
    }
</script>

<svelte:head><title>{title} · VoyageTrack</title></svelte:head>
<div class="space-y-5" data-testid="operations-draft-list">
    <header class="flex flex-wrap items-center justify-between gap-3">
        <h1 class="text-3xl font-semibold tracking-tight">{title}</h1>
        <Button size="lg" href="/operations/new"><Upload />{$_("operations-new-trail")}</Button>
    </header>
    {#if mediaMode}<p class="text-sm text-muted-foreground">{$_("operations-choose-trail-media")}</p>{/if}
    <Card.Root class="gap-0 py-0">
        <form action="/operations" method="GET" role="search" class="flex flex-wrap items-center gap-3 p-4 sm:p-5">
            {#if mediaMode}<input type="hidden" name="mode" value="media" />{/if}
            <div class="relative w-full sm:max-w-sm sm:min-w-44 sm:flex-1">
                <Label for="operations-search" class="sr-only">{$_("operations-search-trails")}</Label>
                <Search class="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                    id="operations-search"
                    type="search"
                    name="q"
                    value={query}
                    maxlength={120}
                    class="pl-9"
                    placeholder={$_("workspace-name-placeholder")}
                />
            </div>
            <Label for="operations-status" class="sr-only">{$_("operations-status-filter")}</Label>
            <NativeSelect.Root
                id="operations-status"
                name="status"
                value={status}
                class="min-w-36 flex-1 sm:w-48 sm:flex-none"
            >
                <NativeSelect.Option value="">{$_("operations-all-statuses")}</NativeSelect.Option>
                {#each statuses as value}<NativeSelect.Option {value}>
                        {$_(`operations-status-${value}`)}
                    </NativeSelect.Option>{/each}
            </NativeSelect.Root>
            <Button type="submit" variant="outline">{$_("operations-search")}</Button>
            {#if query || status}<Button href={reset} variant="ghost">{$_("reset")}</Button>{/if}
            <span class="ml-auto text-sm text-muted-foreground max-md:hidden">
                {$_("operations-result-count", { values: { count: drafts.totalItems } })}
            </span>
        </form>
        {#if drafts.items.length}
            <Table.Root aria-label={title} class="table-fixed">
                <Table.Header class="border-y border-border bg-muted text-sm max-lg:sr-only">
                    <Table.Row>
                        <Table.Head class="pl-5">{$_("operations-trail-name")}</Table.Head>
                        <Table.Head class="w-44">{$_("operations-status-filter")}</Table.Head>
                        <Table.Head class="w-28 max-xl:hidden">{$_("operations-media")}</Table.Head>
                        <Table.Head class="w-32">{$_("workspace-update")}</Table.Head>
                        <Table.Head class="w-56 pr-5 text-right">{$_("workspace-action")}</Table.Head>
                    </Table.Row>
                </Table.Header>
                <Table.Body class="max-lg:block">
                    {#each drafts.items as draft (draft.id)}
                        {@const cover = draft.assets.find((asset) => asset.id === draft.document.coverAssetId)}
                        {@const editor = `/operations/${draft.id}`}
                        <Table.Row
                            class="border-border max-lg:grid max-lg:grid-cols-[minmax(0,1fr)_auto] max-lg:items-center max-lg:gap-2 max-lg:border-t max-lg:border-b-0 max-lg:p-4"
                        >
                            <Table.Cell class="min-w-0 whitespace-normal max-lg:p-0 lg:py-4 lg:pl-5">
                                <article class="flex min-w-0 items-center gap-3">
                                    <div
                                        class="grid h-12 w-16 shrink-0 place-items-center overflow-hidden rounded-lg bg-muted text-muted-foreground max-sm:hidden xl:w-20"
                                    >
                                        {#if cover && !failedImages[cover.id]}
                                            <img
                                                src={cover.url}
                                                alt=""
                                                class="size-full object-cover"
                                                loading="lazy"
                                                onerror={() => (failedImages[cover.id] = true)}
                                            />
                                        {:else}<Mountain class="size-5" />{/if}
                                    </div>
                                    <div class="min-w-0 space-y-1">
                                        <h2 class="truncate font-semibold">
                                            <a
                                                class="hover:text-accent-foreground"
                                                title={draft.name}
                                                href={mediaMode ? `${editor}/media` : editor}
                                            >
                                                {draft.name || $_("operations-untitled-trail")}
                                            </a>
                                        </h2>
                                        {#if draft.document.summary}<p
                                                class="truncate text-xs text-muted-foreground"
                                                title={draft.document.summary}
                                            >
                                                {draft.document.summary}
                                            </p>{/if}
                                        <p class="truncate text-xs text-muted-foreground">
                                            {draft.track
                                                ? `${(draft.track.distance / 1000).toFixed(2)} km · ↑ ${Math.round(draft.track.elevation_gain)} m`
                                                : $_("operations-no-track")}
                                        </p>
                                        {#if draft.status === "returned" && draft.reason}<p
                                                class="line-clamp-2 text-xs wrap-anywhere text-destructive"
                                            >
                                                {$_("operations-review-reason")}: {draft.reason}
                                            </p>{/if}
                                    </div>
                                </article>
                            </Table.Cell>
                            <Table.Cell class="max-lg:p-0"><StatusBadge status={draft.status} /></Table.Cell>
                            <Table.Cell class="text-muted-foreground max-xl:hidden">
                                {$_("workspace-count-media", { values: { count: draft.assets.length } })}
                            </Table.Cell>
                            <Table.Cell class="text-xs text-muted-foreground tabular-nums max-lg:p-0">
                                <time datetime={draft.updated}>{draft.updated.slice(0, 10)}</time>
                            </Table.Cell>
                            <Table.Cell class="max-lg:col-span-2 max-lg:p-0 lg:pr-4">
                                <div class="flex flex-wrap items-center gap-1 lg:justify-end">
                                    <Button size="sm" variant={mediaMode ? "ghost" : "secondary"} href={editor}>
                                        {draft.status === "pending" ? $_("operations-view-content") : $_("operations-edit")}
                                    </Button>
                                    <Button size="sm" variant={mediaMode ? "secondary" : "ghost"} href={`${editor}/media`}>
                                        {$_("operations-media")}
                                    </Button>
                                    <Button size="sm" variant="ghost" href={`${editor}/preview`}>
                                        {$_("operations-preview")}
                                    </Button>
                                </div>
                            </Table.Cell>
                        </Table.Row>
                    {/each}
                </Table.Body>
            </Table.Root>
        {:else}
            <Empty.Root class="min-h-64 rounded-none border-t border-solid border-border">
                <Empty.Header>
                    <Empty.Media variant="icon" class="size-12 bg-accent text-accent-foreground">
                        <Mountain class="size-6" />
                    </Empty.Media>
                    <Empty.Description>
                        {query || status ? $_("operations-no-matching-trails") : $_("operations-no-trails")}
                    </Empty.Description>
                </Empty.Header>
                {#if query || status}<Button variant="outline" href={reset}>{$_("operations-clear-filters")}</Button>{/if}
            </Empty.Root>
        {/if}
        {#if drafts.totalPages > 1}
            <div class="border-t border-border px-4 py-3">
                <Pagination
                    page={drafts.page}
                    totalPages={drafts.totalPages}
                    perPage={drafts.perPage}
                    onpagination={paginate}
                />
            </div>
        {/if}
    </Card.Root>
</div>
