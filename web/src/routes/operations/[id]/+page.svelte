<script lang="ts">
    import { _ } from "svelte-i18n";
    import type { PageData } from "./$types";
    import OperationsShell from "#lib/components/operations/operations_shell.svelte";
    import DraftEditor from "#lib/components/operations/draft_editor.svelte";
    let { data }: { data: PageData } = $props();
</script>
<svelte:head><title>{data.draft.name || $_("operations-edit-content")} · VoyageTrack</title></svelte:head>
<OperationsShell draftId={data.draft.id}>
    {#key data.draft.id}<DraftEditor initialDraft={data.draft} />{/key}
</OperationsShell>
