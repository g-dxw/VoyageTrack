<script lang="ts">
    import { page } from "$app/state";
    import { _ } from "svelte-i18n";
    import type { PageData } from "./$types";
    import OperationsShell from "#lib/components/operations/operations_shell.svelte";
    import StatusBadge from "#lib/components/operations/status_badge.svelte";
    let { data }: { data: PageData } = $props();
    let failedImages = $state<Record<string, boolean>>({});
    const mediaMode = $derived(page.url.searchParams.get("mode") === "media");
    const statuses = ["draft", "pending", "returned", "published"] as const;
    const keys = { draft: "operations-status-draft", pending: "operations-status-pending", returned: "operations-status-returned", published: "operations-status-published" } as const;
    function pageHref(number: number) {
        const params = new URLSearchParams(page.url.search);
        params.set("page", String(number));
        return `/operations?${params}`;
    }
    function date(value: string) { const parsed = new Date(value); return Number.isNaN(parsed.valueOf()) ? "—" : parsed.toLocaleDateString(); }
</script>
<svelte:head><title>{$_("operations-my-trails")} · VoyageTrack</title></svelte:head>
<OperationsShell active={mediaMode ? "media" : "trails"}>
    <div class="space-y-6" data-testid="operations-draft-list">
        <header class="flex flex-wrap items-start justify-between gap-4"><div><h1 class="text-3xl font-semibold">{mediaMode ? $_("operations-media-library") : $_("operations-my-trails")}</h1><p class="mt-2 max-w-2xl text-sm text-content/70">{mediaMode ? $_("operations-choose-trail-media") : $_("operations-list-help")}</p></div><a class="btn-primary inline-flex min-h-11 items-center gap-2 px-4 py-2" href="/operations/new"><i class="fa fa-upload" aria-hidden="true"></i>{$_("operations-new-trail")}</a></header>
        <form action="/operations" method="GET" class="flex flex-wrap items-end gap-3 rounded-xl border border-input-border p-4">
            {#if mediaMode}<input type="hidden" name="mode" value="media" />{/if}
            <label for="operations-search" class="min-w-0 grow text-sm font-medium">{$_("operations-search-trails")}<input id="operations-search" type="search" name="q" value={page.url.searchParams.get("q") ?? ""} class="mt-1 min-h-11 w-full rounded-lg border border-input-border bg-input-background px-3 py-2" /></label>
            <label for="operations-status" class="text-sm font-medium">{$_("operations-status-filter")}<select id="operations-status" name="status" value={page.url.searchParams.get("status") ?? ""} class="mt-1 block min-h-11 rounded-lg border border-input-border bg-input-background px-3 py-2"><option value="">{$_("operations-all-statuses")}</option>{#each statuses as status}<option value={status}>{$_(keys[status])}</option>{/each}</select></label>
            <button type="submit" class="btn-secondary min-h-11 px-4 py-2">{$_("operations-search")}</button>
            <a href={mediaMode ? "/operations?mode=media" : "/operations"} class="inline-flex min-h-11 items-center px-2 text-sm underline">{$_("operations-clear-filters")}</a>
        </form>
        <p class="text-sm text-content/70">{$_("operations-result-count", { values: { count: data.drafts.totalItems } })}</p>
        {#if !data.drafts.items.length}
            <div class="space-y-4 rounded-xl border border-input-border p-8 text-center"><i class="fa fa-route text-3xl" aria-hidden="true"></i><p>{page.url.searchParams.get("q") || page.url.searchParams.get("status") ? $_("operations-no-matching-trails") : $_("operations-no-trails")}</p><a href="/operations/new" class="btn-secondary inline-flex min-h-11 items-center px-4 py-2">{$_("operations-new-trail")}</a></div>
        {:else}
            <div class="space-y-3">
                {#each data.drafts.items as draft (draft.id)}
                    {@const cover = draft.assets.find(asset => asset.id === draft.document.coverAssetId)}
                    <article class="grid min-w-0 gap-4 rounded-xl border border-input-border p-4 sm:grid-cols-[9rem_minmax(0,1fr)] lg:grid-cols-[9rem_minmax(0,1fr)_auto]">
                        <a href={`/operations/${draft.id}${mediaMode ? "/media" : ""}`} class="flex aspect-video items-center justify-center overflow-hidden rounded-lg bg-input-background" aria-label={draft.name || $_("operations-untitled-trail")}>{#if cover && !failedImages[cover.id]}<img src={cover.url} alt="" class="h-full w-full object-cover" loading="lazy" onerror={() => failedImages[cover.id] = true} />{:else}<i class="fa fa-mountain text-3xl text-content/40" aria-hidden="true"></i>{/if}</a>
                        <div class="min-w-0 space-y-2"><div class="flex flex-wrap items-center gap-3"><h2 class="min-w-0 break-words text-xl font-semibold"><a href={`/operations/${draft.id}${mediaMode ? "/media" : ""}`} class="underline-offset-4 hover:underline">{draft.name || $_("operations-untitled-trail")}</a></h2><StatusBadge status={draft.status} /></div><p class="line-clamp-2 whitespace-pre-wrap break-words text-sm text-content/70">{draft.document.summary || $_("operations-summary-missing")}</p><p class="text-sm text-content/70">{draft.track ? `${(draft.track.distance / 1000).toFixed(2)} km · ${Math.round(draft.track.elevation_gain)} m ↑` : $_("operations-no-track")} · {$_("operations-updated")} {date(draft.updated)}</p>{#if draft.status === "returned" && draft.reason}<p class="line-clamp-2 break-words text-sm">{$_("operations-review-reason")}: {draft.reason}</p>{/if}</div>
                        <div class="flex flex-wrap items-center gap-2 sm:col-start-2 lg:col-start-3"><a href={`/operations/${draft.id}`} class="btn-secondary inline-flex min-h-11 items-center px-3 py-2">{draft.status === "pending" ? $_("operations-view-content") : $_("operations-edit")}</a><a href={`/operations/${draft.id}/media`} class="btn-secondary inline-flex min-h-11 items-center px-3 py-2">{$_("operations-media")}</a><a href={`/operations/${draft.id}/preview`} class="inline-flex min-h-11 items-center px-2 text-sm underline">{$_("operations-preview")}</a></div>
                    </article>
                {/each}
            </div>
        {/if}
        <nav class="flex flex-wrap items-center justify-between gap-3" aria-label={$_("operations-pagination")}><span class="text-sm">{$_("operations-page-count", { values: { page: data.drafts.page, pages: Math.max(data.drafts.totalPages, 1) } })}</span><div class="flex gap-2">{#if data.drafts.page > 1}<a class="btn-secondary inline-flex min-h-11 items-center px-4 py-2" href={pageHref(data.drafts.page - 1)}>{$_("operations-previous-page")}</a>{/if}{#if data.drafts.page < data.drafts.totalPages}<a class="btn-secondary inline-flex min-h-11 items-center px-4 py-2" href={pageHref(data.drafts.page + 1)}>{$_("operations-next-page")}</a>{/if}</div></nav>
    </div>
</OperationsShell>
