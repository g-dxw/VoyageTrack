<script lang="ts">
    import { untrack } from "svelte";
    import { _ } from "svelte-i18n";
    import type { ArticleDocument, Asset, AssetCategory, Draft } from "#lib/models/operations.ts";
    import { deleteAsset, operationsErrorKey, readDraft, updateAsset, uploadAsset } from "#lib/util/operations_api.ts";
    import { mediaFileIsSupported, referencedAssetIds, selectedAssets } from "./editor_state";

    let { draft, onupdated, oninsert, onbusychange, referenceDocument, readonly = false }: {
        draft: Draft; onupdated: (next: Draft, reload?: boolean) => void; oninsert?: (assets: Asset[], index: number) => void; onbusychange?: (busy: boolean) => void; referenceDocument?: ArticleDocument; readonly?: boolean;
    } = $props();
    const uid = $props.id();
    const categories: AssetCategory[] = ["sandbox", "diagram", "photo", "waypoint"];
    const categoryKeys = { sandbox: "operations-category-sandbox", diagram: "operations-category-diagram", photo: "operations-category-photo", waypoint: "operations-category-waypoint" } as const;
    let categoryFilter = $state<AssetCategory | "all">("all");
    let search = $state("");
    let selectedId = $state("");
    let checkedIds = $state<string[]>([]);
    let beforeBlock = $state("");
    let title = $state("");
    let caption = $state("");
    let waypoint = $state("");
    let category = $state<AssetCategory>("photo");
    let uploadCategory = $state<AssetCategory>("photo");
    let busy = $state(false);
    let errorKey = $state("");
    let notice = $state("");
    let failedImages = $state<Record<string, boolean>>({});
    let uploadQueue = $state<File[]>([]);
    let queuedCategory = $state<AssetCategory>("photo");
    const conflict = $derived(errorKey === "operations-error-conflict");
    const disabled = $derived(readonly || draft.status === "pending" || busy);
    const selected = $derived(draft.assets.find(asset => asset.id === selectedId));
    const document = $derived(referenceDocument ?? draft.document);
    const references = $derived(referencedAssetIds(document));
    const points = $derived(document.blocks.filter(block => block.type === "waypoint"));
    const insertion = $derived(selectedAssets(draft.assets, checkedIds));
    const visible = $derived(draft.assets.filter(asset => (categoryFilter === "all" || asset.category === categoryFilter) && `${asset.title} ${asset.filename}`.toLocaleLowerCase().includes(search.toLocaleLowerCase())));

    $effect(() => { onbusychange?.(busy); });

    $effect(() => {
        const asset = selected;
        untrack(() => {
            title = asset?.title ?? "";
            caption = asset?.caption ?? "";
            category = asset?.category ?? "photo";
            waypoint = asset?.waypoint ?? "";
        });
    });

    function toggleChecked(id: string) {
        checkedIds = checkedIds.includes(id) ? checkedIds.filter(value => value !== id) : [...checkedIds, id];
    }

    function insertSelected() {
        if (disabled || !insertion.length) return;
        if (document.blocks.length >= 100) { errorKey = "operations-block-limit"; return; }
        const index = document.blocks.findIndex(block => block.id === beforeBlock);
        oninsert?.(insertion, index < 0 ? document.blocks.length : index);
    }

    async function chooseFiles(event: Event) {
        const input = event.currentTarget as HTMLInputElement;
        const files = Array.from(input.files ?? []);
        input.value = "";
        if (!files.length || disabled) return;
        errorKey = "";
        notice = "";
        for (const file of files) {
            if (!mediaFileIsSupported(file)) { errorKey = "operations-media-type-error"; return; }
            if (file.size > 20 * 1024 * 1024) { errorKey = "operations-media-size-error"; return; }
        }
        uploadQueue = files;
        queuedCategory = uploadCategory;
        await processUploads();
    }

    async function processUploads() {
        if (disabled || !uploadQueue.length) return;
        busy = true; errorKey = ""; notice = "";
        let current = draft;
        try {
            while (uploadQueue.length) {
                const file = uploadQueue[0];
                const next = await uploadAsset(current.id, current.revision, file, queuedCategory, file.name.replace(/\.[^.]+$/, ""), "");
                current = next;
                onupdated(next);
                uploadQueue = uploadQueue.slice(1);
            }
            notice = "operations-upload-complete";
        } catch (cause) {
            errorKey = operationsErrorKey(cause);
        } finally { busy = false; }
    }

    async function refreshLibrary() {
        if (disabled) return;
        busy = true; errorKey = ""; notice = "";
        try {
            const latest = await readDraft(draft.id);
            // A refresh adopts the full server draft. Never attach a new
            // revision to stale article text in the inline editor.
            onupdated(latest, true);
            checkedIds = selectedAssets(latest.assets, checkedIds).map(asset => asset.id);
            if (!latest.document.blocks.some(block => block.id === beforeBlock)) beforeBlock = "";
            notice = "operations-reloaded";
        }
        catch (cause) { errorKey = operationsErrorKey(cause); }
        finally { busy = false; }
    }

    async function saveMetadata() {
        if (!selected || disabled) return;
        busy = true; errorKey = ""; notice = "";
        try {
            const next = await updateAsset(draft.id, selected.id, { revision: draft.revision, category, title, caption, waypoint });
            onupdated(next); notice = "operations-media-saved";
        } catch (cause) { errorKey = operationsErrorKey(cause); }
        finally { busy = false; }
    }

    async function removeSelected() {
        if (!selected || disabled || references.has(selected.id)) return;
        busy = true; errorKey = ""; notice = "";
        try {
            const id = selected.id;
            const next = await deleteAsset(draft.id, id, draft.revision);
            onupdated(next); checkedIds = checkedIds.filter(value => value !== id); selectedId = "";
            notice = "operations-media-deleted";
        } catch (cause) { errorKey = operationsErrorKey(cause); }
        finally { busy = false; }
    }
</script>

<section class="space-y-5" aria-label={$_("operations-media-library")}>
    {#if errorKey}<div role="alert" class="space-y-3 rounded-lg border border-input-border p-4"><p>{$_(errorKey)}</p>{#if conflict}<p class="text-sm">{$_("operations-media-conflict-help")}</p><button class="btn-secondary min-h-11 px-3 py-2" disabled={disabled} onclick={refreshLibrary}>{$_("operations-discard-reload")}</button>{/if}</div>{/if}
    {#if uploadQueue.length && !busy}<div class="flex flex-wrap items-center gap-3 rounded-lg border border-input-border p-4"><p class="text-sm">{$_("operations-upload-remaining", { values: { count: uploadQueue.length } })}</p><button class="btn-secondary min-h-11 px-3 py-2" disabled={disabled || conflict} onclick={processUploads}>{$_("operations-retry-upload")}</button></div>{/if}
    {#if notice}<p role="status" class="text-sm">{$_(notice)}</p>{/if}
    <div class="flex flex-wrap items-end gap-4">
        <label for={`${uid}-upload-category`} class="min-w-40 text-sm font-medium">{$_("operations-upload-category")}
            <select id={`${uid}-upload-category`} bind:value={uploadCategory} disabled={disabled} class="mt-1 block min-h-11 w-full rounded-lg border border-input-border bg-input-background px-3 py-2">
                {#each categories as item}<option value={item}>{$_(categoryKeys[item])}</option>{/each}
            </select>
        </label>
        <label class="btn-primary inline-flex min-h-11 cursor-pointer items-center px-4 py-2 focus-within:outline-2 focus-within:outline-offset-2" class:opacity-50={disabled}>
            <i class="fa fa-upload mr-2" aria-hidden="true"></i>{busy ? $_("operations-uploading") : $_("operations-upload-media")}
            <input class="sr-only" type="file" accept="image/jpeg,image/png,image/webp,image/svg+xml,.jpg,.jpeg,.png,.webp,.svg" multiple disabled={disabled} onchange={chooseFiles} aria-label={$_("operations-upload-media")} />
        </label>
        <p class="max-w-lg text-sm text-content/70">{$_("operations-media-formats")}</p>
    </div>
    <div class="flex flex-wrap gap-2" aria-label={$_("operations-category-filter")}>
        <button class="btn-secondary min-h-11 px-3 py-2" class:font-bold={categoryFilter === "all"} aria-pressed={categoryFilter === "all"} onclick={() => categoryFilter = "all"}>{$_("operations-all")} ({draft.assets.length})</button>
        {#each categories as item}<button class="btn-secondary min-h-11 px-3 py-2" class:font-bold={categoryFilter === item} aria-pressed={categoryFilter === item} onclick={() => categoryFilter = item}>{$_(categoryKeys[item])} ({draft.assets.filter(asset => asset.category === item).length})</button>{/each}
    </div>
    <label for={`${uid}-search`} class="block text-sm font-medium">{$_("operations-search-media")}
        <input id={`${uid}-search`} type="search" bind:value={search} class="mt-1 min-h-11 w-full rounded-lg border border-input-border bg-input-background px-3 py-2" />
    </label>
    <div class="grid min-w-0 gap-5 xl:grid-cols-[minmax(0,1fr)_18rem]">
        <div class="min-w-0">
            {#if visible.length === 0}
                <div class="rounded-xl border border-input-border p-8 text-center"><i class="fa fa-image mb-3 text-3xl" aria-hidden="true"></i><p>{draft.assets.length ? $_("operations-no-matching-media") : $_("operations-no-media")}</p></div>
            {:else}
                <div class="grid min-w-0 grid-cols-1 gap-4 sm:grid-cols-2 2xl:grid-cols-3">
                    {#each visible as asset (asset.id)}
                        <article class="min-w-0 rounded-xl border border-input-border p-3" class:ring-2={selectedId === asset.id}>
                            <button type="button" class="w-full min-w-0 rounded-lg text-left focus-visible:outline-2 focus-visible:outline-offset-2" onclick={() => selectedId = asset.id} aria-pressed={selectedId === asset.id}>
                                <div class="mb-3 flex aspect-video items-center justify-center overflow-hidden rounded-lg bg-input-background">
                                    {#if !failedImages[asset.id]}<img src={asset.url} alt={asset.title || asset.filename} loading="lazy" class="h-full w-full object-contain" onerror={() => failedImages[asset.id] = true} />{:else}<i class="fa fa-mountain text-3xl text-content/40" aria-hidden="true"></i>{/if}
                                </div>
                                <p class="break-words font-semibold">{asset.title || asset.filename}</p>
                                <p class="mt-1 break-words text-sm text-content/70">{$_(categoryKeys[asset.category])} · {asset.filename.split(".").pop()?.toUpperCase()}</p>
                            </button>
                            {#if oninsert}<label class="mt-3 flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" checked={checkedIds.includes(asset.id)} disabled={disabled} onchange={() => toggleChecked(asset.id)} />{$_("operations-select-for-insertion")}</label>{/if}
                        </article>
                    {/each}
                </div>
            {/if}
        </div>
        <aside class="min-w-0 self-start rounded-xl border border-input-border p-4">
            <h3 class="text-xl font-semibold">{$_("operations-media-info")}</h3>
            {#if selected}
                <p class="mt-3 break-all text-sm text-content/70">{selected.filename}</p>
                <fieldset disabled={disabled} class="mt-4 space-y-4">
                    <label for={`${uid}-title`} class="block text-sm font-medium">{$_("operations-media-title")}<input id={`${uid}-title`} bind:value={title} maxlength="240" class="mt-1 min-h-11 w-full rounded-lg border border-input-border bg-input-background px-3 py-2" /></label>
                    <label for={`${uid}-category`} class="block text-sm font-medium">{$_("operations-category")}<select id={`${uid}-category`} bind:value={category} class="mt-1 min-h-11 w-full rounded-lg border border-input-border bg-input-background px-3 py-2">{#each categories as item}<option value={item}>{$_(categoryKeys[item])}</option>{/each}</select></label>
                    <label for={`${uid}-caption`} class="block text-sm font-medium">{$_("operations-caption")}<textarea id={`${uid}-caption`} bind:value={caption} maxlength="2000" rows="3" class="mt-1 w-full rounded-lg border border-input-border bg-input-background px-3 py-2"></textarea></label>
                    <label for={`${uid}-waypoint`} class="block text-sm font-medium">{$_("operations-linked-point")}<select id={`${uid}-waypoint`} bind:value={waypoint} class="mt-1 min-h-11 w-full rounded-lg border border-input-border bg-input-background px-3 py-2"><option value="">{$_("operations-no-linked-point")}</option>{#each points as point}<option value={point.id}>{point.point?.name || point.title || $_("operations-block-point")}</option>{/each}{#if waypoint && !points.some(point => point.id === waypoint)}<option value={waypoint}>{waypoint}</option>{/if}</select></label>
                    <button type="button" class="btn-primary min-h-11 w-full px-3 py-2" onclick={saveMetadata}>{$_("operations-save-media")}</button>
                    <button type="button" class="btn-secondary min-h-11 w-full px-3 py-2" disabled={disabled || references.has(selected.id)} onclick={removeSelected}>{$_("operations-delete-media")}</button>
                </fieldset>
                {#if references.has(selected.id)}<p class="mt-3 text-sm text-content/70">{$_("operations-media-in-use")}</p>{/if}
            {:else}<p class="mt-4 text-sm text-content/70">{$_("operations-select-media-help")}</p>{/if}
        </aside>
    </div>
    {#if oninsert && draft.status !== "pending"}
        <div class="flex flex-wrap items-end gap-3">
            <label for={`${uid}-position`} class="min-w-0 max-w-full text-sm font-medium">{$_("operations-insert-position")}
                <select id={`${uid}-position`} bind:value={beforeBlock} disabled={disabled} class="mt-1 block min-h-11 w-full max-w-md rounded-lg border border-input-border bg-input-background px-3 py-2">
                    <option value="">{$_("operations-insert-end")}</option>
                    {#each document.blocks as block, index (block.id)}
                        <option value={block.id}>{$_("operations-insert-before", { values: { number: index + 1, title: block.title || block.point?.name || "" } })}</option>
                    {/each}
                </select>
            </label>
            <button type="button" class="btn-primary inline-flex min-h-11 items-center px-4 py-2" disabled={disabled || !insertion.length} onclick={insertSelected}>{$_("operations-insert-selected")}</button>
        </div>
    {/if}
</section>
