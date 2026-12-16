<script lang="ts">
    import { page } from "$app/state";
    import { _ } from "svelte-i18n";
    import DraftEditor from "#lib/components/operations/draft_editor.svelte";
    import type { PageProps } from "./$types";

    let { data }: PageProps = $props();
</script>

<svelte:head><title>{$_("personal-track-publication")} · VoyageTrack</title></svelte:head>
{#key data.draft.id}
    <DraftEditor initialDraft={data.draft} backHref={`/profile/${page.params.handle}/trails${page.url.searchParams.get("tab") === "history" ? "?tab=history" : ""}`} />
{/key}
