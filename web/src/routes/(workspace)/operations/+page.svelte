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
    import CardCover from "#lib/components/trail/cover/card_cover.svelte";
    import { draftCover } from "#lib/components/trail/cover/card.ts";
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
    </Card.Root>
    {#if drafts.items.length}
        <div class="trail-cover-grid">
            {#each drafts.items as draft (draft.id)}
                {@const cover = draftCover(draft, $_("operations-untitled-trail"))}
                {@const editor = `/operations/${draft.id}`}
                {@const edit = $_(draft.status === "pending" ? "operations-view-content" : "operations-edit")}
                {@const action = mediaMode ? $_("operations-media") : edit}
                <article class="min-w-0">
                    <Card.Root class="h-full gap-0 py-0">
                        <a class="block shrink-0 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary"
                            href={mediaMode ? `${editor}/media` : editor} title={cover.trail.name}
                            aria-label="{cover.trail.name} · {action}" data-sveltekit-preload-data="tap">
                            <CardCover {cover} {action} />
                        </a>
                        <Card.Content class="flex flex-1 flex-col gap-2 p-3">
                            <div class="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                                <StatusBadge status={draft.status} />
                                <span>{$_("workspace-count-media", { values: { count: draft.assets.length } })}</span>
                                <time class="ml-auto tabular-nums" datetime={draft.updated} title={$_("workspace-update")}>{draft.updated.slice(0, 10)}</time>
                            </div>
                            {#if !draft.track}
                                <p class="text-sm text-muted-foreground">{$_("operations-no-track")}</p>
                            {:else if cover.kind === "photo"}
                                <p class="text-sm text-muted-foreground tabular-nums">
                                    {(draft.track.distance / 1000).toFixed(2)} km · ↑ {Math.round(draft.track.elevation_gain)} m
                                </p>
                            {:else if draft.document.summary}
                                <p class="line-clamp-2 text-sm wrap-anywhere text-muted-foreground" title={draft.document.summary}>{draft.document.summary}</p>
                            {/if}
                            {#if draft.status === "returned" && draft.reason}
                                <p class="line-clamp-2 text-sm wrap-anywhere text-destructive">{$_("operations-review-reason")}: {draft.reason}</p>
                            {/if}
                            <div class="mt-auto flex flex-wrap items-center gap-2">
                                <Button variant={mediaMode ? "outline" : "default"} href={editor}>{edit}</Button>
                                <Button variant={mediaMode ? "default" : "outline"} href={`${editor}/media`}>{$_("operations-media")}</Button>
                                <Button variant="ghost" class="ml-auto" href={`${editor}/preview`}>{$_("operations-preview")}</Button>
                            </div>
                        </Card.Content>
                    </Card.Root>
                </article>
            {/each}
        </div>
        <Pagination page={drafts.page} totalPages={drafts.totalPages} perPage={drafts.perPage} onpagination={paginate} />
    {:else}
        <Empty.Root class="min-h-64 border border-solid border-border bg-card">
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
</div>
