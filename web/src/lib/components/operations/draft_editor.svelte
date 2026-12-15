<script lang="ts">
    import { beforeNavigate, goto } from "$app/navigation";
    import { onMount, untrack } from "svelte";
    import { _ } from "svelte-i18n";
    import Editor from "#lib/components/base/editor.svelte";
    import ArticleRenderer from "#lib/components/publishing/article_renderer.svelte";
    import TrackPreview from "#lib/components/publishing/track_preview.svelte";
    import type { ArticleDocument, Asset, ContentBlock, Draft } from "#lib/models/operations.ts";
    import { operationsErrorKey, readDraft, saveDraft, submitDraft, uploadTrack } from "#lib/util/operations_api.ts";
    import { sanitizeHTML } from "#lib/util/sanitize_html.ts";
    import { copyDocument, mediaBlock, moveBlock, moveImage, newContentBlock, serializedEditor } from "./editor_state";
    import MediaLibrary from "./media_library.svelte";
    import StatusBadge from "./status_badge.svelte";

    let { initialDraft }: { initialDraft: Draft } = $props();
    const uid = $props.id();
    let current = $state<Draft>(untrack(() => initialDraft));
    let name = $state(untrack(() => initialDraft.name));
    let content = $state<ArticleDocument>(untrack(() => copyDocument(initialDraft.document)));
    let baseline = $state(untrack(() => serializedEditor(initialDraft.name, initialDraft.document)));
    let busy = $state(false);
    let mediaBusy = $state(false);
    let showMedia = $state(false);
    let showPreview = $state(false);
    let errorKey = $state("");
    let noticeKey = $state("");
    const conflict = $derived(errorKey === "operations-error-conflict");
    let pendingNavigation = $state("");
    let allowNavigation = false;
    let failedImages = $state<Record<string, boolean>>({});
    const dirty = $derived(serializedEditor(name, content) !== baseline);
    const locked = $derived(current.status === "pending");
    const disabled = $derived(locked || busy || mediaBusy);
    const pointBlocks = $derived(content.blocks.filter(block => block.type === "waypoint"));
    const cover = $derived(current.assets.find(asset => asset.id === content.coverAssetId));
    const blockLabels = { text: "operations-block-text", media: "operations-block-media", waypoint: "operations-block-point" } as const;

    onMount(() => {
        const protect = (event: BeforeUnloadEvent) => {
            if (dirty || busy || mediaBusy) { event.preventDefault(); event.returnValue = ""; }
        };
        window.addEventListener("beforeunload", protect);
        return () => window.removeEventListener("beforeunload", protect);
    });

    beforeNavigate(navigation => {
        if (busy || mediaBusy) { navigation.cancel(); noticeKey = "operations-operation-running"; return; }
        if (!dirty || allowNavigation) return;
        if (navigation.to && navigation.from && navigation.to.url.pathname === navigation.from.url.pathname && navigation.to.url.search === navigation.from.url.search) return;
        navigation.cancel();
        if (navigation.to) pendingNavigation = navigation.to.url.pathname + navigation.to.url.search + navigation.to.url.hash;
    });

    function acceptServer(next: Draft, replace = false) {
        current = next;
        baseline = serializedEditor(next.name, next.document);
        if (replace) {
            name = next.name;
            content = copyDocument(next.document);
            errorKey = "";
            noticeKey = "";
        }
    }

    async function saveChanges(): Promise<Draft | null> {
        if (disabled) return null;
        if (!name.trim()) { errorKey = "operations-name-required"; return null; }
        if (!dirty) return current;
        busy = true; errorKey = ""; noticeKey = "";
        try {
            const next = await saveDraft(current.id, { revision: current.revision, name: name.trim(), document: copyDocument(content) });
            acceptServer(next, true); noticeKey = "operations-draft-saved";
            return next;
        } catch (cause) {
            errorKey = operationsErrorKey(cause);
            return null;
        } finally { busy = false; }
    }

    async function submit() {
        if (disabled) return;
        if (!content.summary.trim()) { errorKey = "operations-summary-required"; return; }
        if (!current.track) { errorKey = "operations-track-required"; return; }
        const saved = await saveChanges();
        if (!saved) return;
        busy = true; errorKey = ""; noticeKey = "";
        try {
            const next = await submitDraft(saved.id, saved.revision);
            acceptServer(next, true); noticeKey = "operations-submitted";
        } catch (cause) {
            errorKey = operationsErrorKey(cause);
        } finally { busy = false; }
    }

    async function reloadServer() {
        if (busy || mediaBusy) return;
        busy = true; errorKey = ""; noticeKey = "";
        try { acceptServer(await readDraft(current.id), true); noticeKey = "operations-reloaded"; }
        catch (cause) { errorKey = operationsErrorKey(cause); }
        finally { busy = false; }
    }

    async function replaceTrack(event: Event) {
        const input = event.currentTarget as HTMLInputElement;
        const file = input.files?.[0]; input.value = "";
        if (!file || disabled) return;
        if (file.size > 20 * 1024 * 1024) { errorKey = "operations-track-size-error"; return; }
        const saved = await saveChanges();
        if (!saved) return;
        busy = true; errorKey = ""; noticeKey = "";
        try { acceptServer(await uploadTrack(saved.id, saved.revision, file), true); noticeKey = "operations-track-uploaded"; }
        catch (cause) { errorKey = operationsErrorKey(cause); }
        finally { busy = false; }
    }

    function addBlock(type: ContentBlock["type"]) {
        if (disabled || content.blocks.length >= 100) return;
        content.blocks = [...content.blocks, newContentBlock(crypto.randomUUID(), type, type === "text" ? $_("operations-new-section") : "")];
    }

    function removeBlock(id: string) {
        if (!disabled) content.blocks = content.blocks.filter(block => block.id !== id);
    }

    function insertMedia(assets: Asset[], index: number) {
        if (disabled || !assets.length || content.blocks.length >= 100) return;
        content.blocks.splice(index, 0, mediaBlock(crypto.randomUUID(), assets, $_("operations-block-media")));
        showMedia = false;
        noticeKey = "operations-media-inserted-unsaved";
    }

    function toggleBlockAsset(block: ContentBlock, id: string) {
        const ids = block.assetIds ?? [];
        block.assetIds = ids.includes(id) ? ids.filter(value => value !== id) : [...ids, id];
    }

    async function openMediaPage() {
        const saved = dirty ? await saveChanges() : current;
        if (saved) await goto(`/operations/${saved.id}/media`);
    }

    async function discardAndLeave() {
        const target = pendingNavigation;
        if (!target) return;
        allowNavigation = true; pendingNavigation = "";
        try { await goto(target); } finally { allowNavigation = false; }
    }
</script>

<div class="space-y-6" data-testid="operations-editor">
    <header class="flex flex-wrap items-start justify-between gap-4">
        <div class="min-w-0 space-y-2"><a href="/operations" class="inline-flex min-h-11 items-center text-sm underline">{$_("operations-back-to-trails")}</a><div class="flex flex-wrap items-center gap-3"><h1 class="text-3xl font-semibold">{$_("operations-edit-content")}</h1><StatusBadge status={current.status} /></div><p class="text-sm text-content/70">{dirty ? $_("operations-unsaved-changes") : $_("operations-saved-version", { values: { version: current.revision } })}</p></div>
        <div class="flex flex-wrap gap-2">
            <button type="button" class="btn-secondary min-h-11 px-4 py-2" disabled={busy || mediaBusy} onclick={() => showPreview = !showPreview}>{showPreview ? $_("operations-return-editor") : $_("operations-preview")}</button>
            {#if !locked}<button type="button" class="btn-secondary min-h-11 px-4 py-2" disabled={disabled || !dirty} onclick={saveChanges}>{busy ? $_("operations-saving") : $_("operations-save-draft")}</button><button type="button" class="btn-primary min-h-11 px-4 py-2" disabled={disabled} onclick={submit}>{$_("operations-submit-review")}</button>{/if}
        </div>
    </header>
    {#if pendingNavigation}<div role="alert" class="rounded-xl border border-input-border p-4 space-y-3"><p>{$_("operations-leave-unsaved")}</p><div class="flex flex-wrap gap-2"><button class="btn-secondary min-h-11 px-3 py-2" onclick={() => pendingNavigation = ""}>{$_("operations-keep-editing")}</button><button class="btn-secondary min-h-11 px-3 py-2" onclick={discardAndLeave}>{$_("operations-discard-leave")}</button></div></div>{/if}
    {#if errorKey}<div role="alert" class="space-y-3 rounded-xl border border-input-border p-4"><p>{$_(errorKey)}</p>{#if conflict}<p class="text-sm">{$_("operations-conflict-preserved")}</p><button type="button" class="btn-secondary min-h-11 px-3 py-2" disabled={busy} onclick={reloadServer}>{$_("operations-discard-reload")}</button>{/if}</div>{/if}
    {#if noticeKey}<p role="status" class="rounded-lg bg-input-background px-4 py-3 text-sm">{$_(noticeKey)}</p>{/if}
    {#if current.reason}<div class="rounded-xl border border-input-border p-4"><h2 class="font-semibold">{$_("operations-review-reason")}</h2><p class="mt-2 whitespace-pre-wrap">{current.reason}</p></div>{/if}
    {#if locked}<p class="rounded-xl border border-input-border p-4">{$_("operations-pending-readonly")}</p>{:else if current.status === "published"}<p class="rounded-xl border border-input-border p-4">{$_("operations-published-edit-help")}</p>{/if}

    {#if showPreview}
        <section class="space-y-8 rounded-xl border border-input-border p-4 sm:p-6" aria-label={$_("operations-article-preview")}><ArticleRenderer document={content} assets={current.assets} {name} track={current.track} />{#if current.track}<TrackPreview document={content} source={`/api/v1/operations/drafts/${encodeURIComponent(current.id)}/track`} title={$_("operations-map-preview")} description={$_("operations-map-preview-help")} downloadLabel={$_("operations-download-track")} />{/if}</section>
    {:else}
        <div class="rounded-xl border border-input-border p-4">
            <div class="flex flex-wrap items-center justify-between gap-4"><div class="min-w-0"><p class="break-words font-semibold">{current.track?.filename ?? $_("operations-no-track")}</p>{#if current.track}<p class="mt-1 text-sm text-content/70">{(current.track.distance / 1000).toFixed(2)} km · {$_("operations-ascent")} {Math.round(current.track.elevation_gain)} m</p>{/if}</div><label class="btn-secondary inline-flex min-h-11 cursor-pointer items-center px-3 py-2 focus-within:outline-2 focus-within:outline-offset-2" class:opacity-50={disabled}>{current.track ? $_("operations-replace-track") : $_("operations-upload-track")}<input class="sr-only" type="file" accept=".gpx,.fit,.tcx,.kml,.kmz" disabled={disabled} onchange={replaceTrack} aria-label={$_("operations-upload-track")} /></label></div>
        </div>
        <div class="grid min-w-0 gap-5 xl:grid-cols-[12rem_minmax(0,1fr)_17rem]">
            <aside class="min-w-0 self-start rounded-xl border border-input-border p-4 xl:sticky xl:top-24">
                <h2 class="mb-3 font-semibold">{$_("operations-article-outline")}</h2>
                <ol class="space-y-2">{#each content.blocks as block, index (block.id)}<li><a href={`#block-${block.id}`} class="inline-flex min-h-11 max-w-full items-center gap-2 break-words rounded-lg px-2 text-sm"><span class="text-content/60">{index + 1}.</span>{block.title || $_(blockLabels[block.type])}</a></li>{/each}</ol>
                <div class="mt-4 space-y-2"><button type="button" class="btn-secondary min-h-11 w-full px-2 py-2" disabled={disabled || content.blocks.length >= 100} onclick={() => addBlock("text")}>+ {$_("operations-add-section")}</button><button type="button" class="btn-secondary min-h-11 w-full px-2 py-2" disabled={disabled || content.blocks.length >= 100} onclick={() => addBlock("waypoint")}>+ {$_("operations-add-point")}</button><button type="button" class="btn-secondary min-h-11 w-full px-2 py-2" disabled={disabled || content.blocks.length >= 100} onclick={() => showMedia = true}>+ {$_("operations-insert-media")}</button></div>
            </aside>
            <div class="min-w-0 space-y-5">
                <fieldset disabled={disabled} class="space-y-4 rounded-xl border border-input-border p-4">
                    <label for={`${uid}-name`} class="block font-medium">{$_("operations-trail-name")}<input id={`${uid}-name`} bind:value={name} maxlength="240" class="mt-2 min-h-11 w-full rounded-lg border border-input-border bg-input-background px-3 py-2" /></label>
                    <label for={`${uid}-summary`} class="block font-medium">{$_("operations-summary")}<textarea id={`${uid}-summary`} bind:value={content.summary} maxlength="2000" rows="3" class="mt-2 w-full rounded-lg border border-input-border bg-input-background px-3 py-2"></textarea></label><p class="text-sm text-content/70">{$_("operations-summary-help")}</p>
                </fieldset>
                {#if !content.blocks.length}<div class="rounded-xl border border-input-border p-6"><p>{$_("operations-empty-article")}</p></div>{/if}
                {#each content.blocks as block, index (block.id)}
                    <section id={`block-${block.id}`} class="scroll-mt-24 space-y-4 rounded-xl border border-input-border p-4" data-testid={`operations-block-${block.type}`}>
                        <div class="flex flex-wrap items-center justify-between gap-2"><p class="text-sm font-semibold">{$_(blockLabels[block.type])}</p><div class="flex gap-1"><button type="button" class="btn-secondary min-h-11 px-3 py-2" disabled={disabled || index === 0} onclick={() => content = moveBlock(content, block.id, -1)} aria-label={`${$_("operations-move-up")}: ${block.title || index + 1}`}><i class="fa fa-arrow-up" aria-hidden="true"></i></button><button type="button" class="btn-secondary min-h-11 px-3 py-2" disabled={disabled || index === content.blocks.length - 1} onclick={() => content = moveBlock(content, block.id, 1)} aria-label={`${$_("operations-move-down")}: ${block.title || index + 1}`}><i class="fa fa-arrow-down" aria-hidden="true"></i></button><button type="button" class="btn-secondary min-h-11 px-3 py-2" disabled={disabled} onclick={() => removeBlock(block.id)} aria-label={`${$_("operations-remove-block")}: ${block.title || index + 1}`}><i class="fa fa-trash" aria-hidden="true"></i></button></div></div>
                        <label for={`${uid}-${block.id}-title`} class="block text-sm font-medium">{$_("operations-section-title")}<input id={`${uid}-${block.id}-title`} bind:value={block.title} disabled={disabled} maxlength="240" class="mt-1 min-h-11 w-full rounded-lg border border-input-border bg-input-background px-3 py-2" /></label>
                        {#if block.type === "text"}
                            {#if locked}<div class="prose max-w-none dark:prose-invert">{@html sanitizeHTML(block.html ?? "")}</div>{:else}<div inert={busy || mediaBusy}><Editor bind:value={block.html} label={$_("operations-section-body")} /></div>{/if}
                        {:else if block.type === "waypoint" && block.point}
                            <fieldset disabled={disabled} class="space-y-3"><label for={`${uid}-${block.id}-point`} class="block text-sm font-medium">{$_("operations-point-name")}<input id={`${uid}-${block.id}-point`} bind:value={block.point.name} maxlength="240" class="mt-1 min-h-11 w-full rounded-lg border border-input-border bg-input-background px-3 py-2" /></label>{#if locked}<div class="prose max-w-none dark:prose-invert">{@html sanitizeHTML(block.point.description)}</div>{:else}<div inert={busy || mediaBusy}><Editor bind:value={block.point.description} label={$_("operations-point-description")} /></div>{/if}<div class="grid gap-3 sm:grid-cols-3"><label for={`${uid}-${block.id}-lat`} class="text-sm">{$_("operations-latitude")}<input id={`${uid}-${block.id}-lat`} type="number" min="-90" max="90" step="any" bind:value={block.point.lat} class="mt-1 min-h-11 w-full rounded-lg border border-input-border bg-input-background px-3 py-2" /></label><label for={`${uid}-${block.id}-lon`} class="text-sm">{$_("operations-longitude")}<input id={`${uid}-${block.id}-lon`} type="number" min="-180" max="180" step="any" bind:value={block.point.lon} class="mt-1 min-h-11 w-full rounded-lg border border-input-border bg-input-background px-3 py-2" /></label><label for={`${uid}-${block.id}-distance`} class="text-sm">{$_("operations-point-distance")}<input id={`${uid}-${block.id}-distance`} type="number" min="0" step="any" bind:value={block.point.distance} class="mt-1 min-h-11 w-full rounded-lg border border-input-border bg-input-background px-3 py-2" /></label></div></fieldset>
                        {/if}
                        {#if block.type !== "text"}
                            <fieldset disabled={disabled} class="space-y-3"><legend class="text-sm font-medium">{$_("operations-block-images")}</legend><div class="grid grid-cols-1 gap-2 sm:grid-cols-2">{#each current.assets as asset (asset.id)}<label class="flex min-h-11 items-center gap-2 rounded-lg border border-input-border p-2 text-sm"><input type="checkbox" checked={block.assetIds?.includes(asset.id) ?? false} onchange={() => toggleBlockAsset(block, asset.id)} /><span class="min-w-0 break-words">{asset.title || asset.filename}</span></label>{/each}</div></fieldset>
                            {#if !current.assets.length}<p class="text-sm text-content/70">{$_("operations-upload-before-insert")}</p>{/if}
                            {#if block.assetIds?.length}
                                <div class="grid grid-cols-2 gap-3">
                                    {#each block.assetIds as id, imageIndex (id)}
                                        {@const asset = current.assets.find(item => item.id === id)}
                                        {#if asset}
                                            <figure class="min-w-0">
                                                <img src={asset.url} alt={asset.title || asset.filename} class="aspect-video w-full rounded-lg bg-input-background object-contain" />
                                                {#if !locked && block.assetIds.length > 1}
                                                    <div class="mt-1 flex flex-wrap gap-1">
                                                        {#each [-1, 1] as direction}
                                                            <button type="button" class="btn-secondary min-h-11 min-w-11 px-2" disabled={disabled || imageIndex + direction < 0 || imageIndex + direction >= block.assetIds.length}
                                                                aria-label={$_(direction < 0 ? "operations-image-earlier" : "operations-image-later", { values: { name: asset.title || asset.filename } })}
                                                                onclick={() => block.assetIds = moveImage(block.assetIds ?? [], imageIndex, direction < 0 ? -1 : 1)}>
                                                                <i class={`fa fa-arrow-${direction < 0 ? "left" : "right"}`} aria-hidden="true"></i>
                                                            </button>
                                                        {/each}
                                                    </div>
                                                {/if}
                                                <figcaption class="mt-1 break-words text-sm text-content/70">{asset.caption || asset.title}</figcaption>
                                            </figure>
                                        {/if}
                                    {/each}
                                </div>
                            {/if}
                        {/if}
                    </section>
                {/each}
            </div>
            <aside class="min-w-0 self-start space-y-4 rounded-xl border border-input-border p-4 xl:sticky xl:top-24">
                <h2 class="text-xl font-semibold">{$_("operations-content-settings")}</h2>
                <label for={`${uid}-cover`} class="block text-sm font-medium">{$_("operations-cover-optional")}<select id={`${uid}-cover`} bind:value={content.coverAssetId} disabled={disabled} class="mt-2 min-h-11 w-full rounded-lg border border-input-border bg-input-background px-3 py-2"><option value="">{$_("operations-no-cover")}</option>{#each current.assets as asset}<option value={asset.id}>{asset.title || asset.filename}</option>{/each}</select></label>
                <div class="flex aspect-video items-center justify-center overflow-hidden rounded-lg bg-input-background">{#if cover && !failedImages[cover.id]}<img src={cover.url} alt={cover.title || cover.filename} class="h-full w-full object-contain" onerror={() => failedImages[cover.id] = true} />{:else}<i class="fa fa-mountain text-3xl text-content/40" aria-hidden="true"></i>{/if}</div>
                <p class="text-sm text-content/70">{$_("operations-cover-help")}</p>
                <button type="button" class="btn-secondary min-h-11 w-full px-3 py-2" disabled={disabled} onclick={() => showMedia = !showMedia}>{$_("operations-upload-and-insert")}</button>
                <button type="button" class="btn-secondary min-h-11 w-full px-3 py-2" disabled={busy || mediaBusy} onclick={openMediaPage}>{$_("operations-open-media-library")}</button>
                <p class="border-t border-input-border pt-4 text-sm text-content/70">{$_("operations-submit-help")}</p>
                <p class="text-sm text-content/70">{$_("operations-point-count", { values: { count: pointBlocks.length } })}</p>
            </aside>
        </div>
        {#if showMedia}<section class="space-y-4 rounded-xl border border-input-border p-4 sm:p-6"><div class="flex items-center justify-between gap-3"><h2 class="text-2xl font-semibold">{$_("operations-media-library")}</h2><button class="btn-secondary min-h-11 px-3 py-2" disabled={mediaBusy} onclick={() => showMedia = false}>{$_("operations-close-media")}</button></div><MediaLibrary draft={current} referenceDocument={content} readonly={locked || busy} onupdated={acceptServer} onbusychange={value => mediaBusy = value} oninsert={insertMedia} /></section>{/if}
    {/if}
</div>
