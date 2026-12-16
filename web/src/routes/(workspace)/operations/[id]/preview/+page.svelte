<script lang="ts">
    import { Button } from "#lib/components/ui/button/index.ts";
    import * as Card from "#lib/components/ui/card/index.ts";
    import { _ } from "svelte-i18n";
    import type { PageData } from "./$types";
    import StatusBadge from "#lib/components/operations/status_badge.svelte";
    import ArticleRenderer from "#lib/components/publishing/article_renderer.svelte";
    import TrackPreview from "#lib/components/publishing/track_preview.svelte";
    let { data }: { data: PageData } = $props();
</script>

<svelte:head><title>{$_("operations-preview")} · VoyageTrack</title></svelte:head>
<div class="space-y-6">
    <header class="flex flex-wrap items-center justify-between gap-3">
        <div class="flex flex-wrap items-center gap-3">
            <h1 class="text-2xl font-semibold">{$_("operations-article-preview")}</h1>
            <StatusBadge status={data.draft.status} />
        </div>
        <Button href={`/operations/${data.draft.id}`} variant="outline">{$_("operations-return-editor")}</Button>
    </header>
    <p class="text-sm text-muted-foreground">{$_("operations-preview-help")}</p>
    <Card.Root class="mx-auto max-w-5xl gap-8 p-4 sm:p-8">
        <ArticleRenderer
            document={data.draft.document}
            assets={data.draft.assets}
            name={data.draft.name}
            track={data.draft.track}
        />{#if data.draft.track}<TrackPreview
                document={data.draft.document}
                source={`/api/v1/operations/drafts/${encodeURIComponent(data.draft.id)}/track`}
                title={$_("operations-map-preview")}
                description={$_("operations-map-preview-help")}
                downloadLabel={$_("operations-download-track")}
            />{/if}
    </Card.Root>
</div>
