<script lang="ts">
    import { Button } from "#lib/components/ui/button/index.ts";
    import { Alert } from "#lib/components/ui/alert/index.ts";
    import { untrack } from "svelte";
    import { beforeNavigate } from "$app/navigation";
    import { _ } from "svelte-i18n";
    import type { PageData } from "./$types";
    import type { Asset, Draft } from "#lib/models/operations.ts";
    import { operationsErrorKey, readDraft, saveDraft } from "#lib/util/operations_api.ts";
    import { copyDocument, mediaBlock } from "#lib/components/operations/editor_state.ts";
    import MediaLibrary from "#lib/components/operations/media_library.svelte";
    import StatusBadge from "#lib/components/operations/status_badge.svelte";
    let { data }: { data: PageData } = $props();
    let current = $state<Draft>(untrack(() => data.draft));
    let busy = $state(false);
    let mediaBusy = $state(false);
    let errorKey = $state("");
    let noticeKey = $state("");
    beforeNavigate((navigation) => {
        if (busy || mediaBusy) {
            navigation.cancel();
            noticeKey = "operations-operation-running";
        }
    });
    async function insert(assets: Asset[], index: number) {
        if (busy || current.status === "pending" || !assets.length) return;
        if (current.document.blocks.length >= 100) {
            errorKey = "operations-block-limit";
            return;
        }
        busy = true;
        errorKey = "";
        noticeKey = "";
        const document = copyDocument(current.document);
        document.blocks.splice(index, 0, mediaBlock(crypto.randomUUID(), assets, $_("operations-block-media")));
        try {
            current = await saveDraft(current.id, { revision: current.revision, name: current.name, document });
            noticeKey = "operations-media-inserted-saved";
        } catch (cause) {
            errorKey = operationsErrorKey(cause);
        } finally {
            busy = false;
        }
    }
    async function refresh() {
        if (busy) return;
        busy = true;
        errorKey = "";
        try {
            current = await readDraft(current.id);
        } catch (cause) {
            errorKey = operationsErrorKey(cause);
        } finally {
            busy = false;
        }
    }
</script>

<svelte:head><title>{$_("operations-media-library")} · VoyageTrack</title></svelte:head>
<div class="space-y-6">
    <header class="flex flex-wrap items-start justify-between gap-4">
        <div>
            <a
                href={`/operations/${current.id}`}
                class="inline-flex items-center text-sm font-medium text-accent-foreground hover:underline"
            >
                {$_("operations-return-editor")}
            </a>
            <h1 class="mt-2 text-3xl font-semibold">{$_("operations-media-library")}</h1>
            <p class="mt-2 wrap-anywhere text-sm text-muted-foreground">{current.name}</p>
        </div>
        <StatusBadge status={current.status} />
    </header>
    {#if current.status === "pending"}<Alert role="note">{$_("operations-pending-readonly")}</Alert>{/if}
    {#if errorKey}<Alert variant="destructive" class="justify-items-start gap-3">
            <p>{$_(errorKey)}</p>
            <Button variant="outline" disabled={busy} onclick={refresh}>{$_("operations-refresh-media")}</Button>
        </Alert>{/if}
    {#if noticeKey}<p role="status" class="text-sm">{$_(noticeKey)}</p>{/if}
    <MediaLibrary
        draft={current}
        readonly={busy}
        onupdated={(next) => (current = next)}
        onbusychange={(value) => (mediaBusy = value)}
        oninsert={insert}
    />
</div>
