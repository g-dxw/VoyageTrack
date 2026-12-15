<script lang="ts">
    import TrackPreview from "./track_preview.svelte";
    import { _ } from "svelte-i18n";
    import type { ArticleDocument } from "#lib/models/operations.ts";
    let { reviewId, document }: { reviewId: string; document: ArticleDocument } = $props();
</script>
<TrackPreview {document} source={`/api/v1/operations/reviews/${encodeURIComponent(reviewId)}/track`} title={$_("publishing-submitted-map")} description={$_("publishing-snapshot-map-note")} downloadLabel={$_("publishing-download-submitted-track")} />
