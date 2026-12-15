<script lang="ts">
    import { _ } from "svelte-i18n";
    import type { PageData } from "./$types";
    import OperationsShell from "#lib/components/operations/operations_shell.svelte";
    import StatusBadge from "#lib/components/operations/status_badge.svelte";
    import ArticleRenderer from "#lib/components/publishing/article_renderer.svelte";
    import TrackPreview from "#lib/components/publishing/track_preview.svelte";
    let { data }: { data: PageData } = $props();
</script>
<svelte:head><title>{$_("operations-preview")} · VoyageTrack</title></svelte:head>
<OperationsShell draftId={data.draft.id}>
    <div class="space-y-6"><header class="flex flex-wrap items-center justify-between gap-3"><div class="flex flex-wrap items-center gap-3"><h1 class="text-2xl font-semibold">{$_("operations-article-preview")}</h1><StatusBadge status={data.draft.status} /></div><a href={`/operations/${data.draft.id}`} class="btn-secondary inline-flex min-h-11 items-center px-4 py-2">{$_("operations-return-editor")}</a></header><p class="text-sm text-content/70">{$_("operations-preview-help")}</p><section class="mx-auto max-w-5xl space-y-8 rounded-xl border border-input-border p-4 sm:p-8"><ArticleRenderer document={data.draft.document} assets={data.draft.assets} name={data.draft.name} track={data.draft.track} />{#if data.draft.track}<TrackPreview document={data.draft.document} source={`/api/v1/operations/drafts/${encodeURIComponent(data.draft.id)}/track`} title={$_("operations-map-preview")} description={$_("operations-map-preview-help")} downloadLabel={$_("operations-download-track")} />{/if}</section></div>
</OperationsShell>
