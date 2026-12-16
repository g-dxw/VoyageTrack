<script lang="ts">
    import { Button, buttonVariants } from "#lib/components/ui/button/index.ts";
    import { Input } from "#lib/components/ui/input/index.ts";
    import { Label } from "#lib/components/ui/label/index.ts";
    import { Textarea } from "#lib/components/ui/textarea/index.ts";
    import { Checkbox } from "#lib/components/ui/checkbox/index.ts";
    import { Alert } from "#lib/components/ui/alert/index.ts";
    import * as NativeSelect from "#lib/components/ui/native-select/index.ts";
    import * as Empty from "#lib/components/ui/empty/index.ts";
    import { cn } from "#lib/utils.ts";
    import Upload from "@lucide/svelte/icons/upload";
    import Images from "@lucide/svelte/icons/images";
    import { untrack } from "svelte";
    import { _ } from "svelte-i18n";
    import type { ArticleDocument, Asset, AssetCategory, Draft } from "#lib/models/operations.ts";
    import { deleteAsset, operationsErrorKey, readDraft, updateAsset, uploadAsset } from "#lib/util/operations_api.ts";
    import { mediaFileIsSupported, referencedAssetIds, selectedAssets } from "./editor_state";

    let {
        draft,
        onupdated,
        oninsert,
        onbusychange,
        referenceDocument,
        readonly = false,
    }: {
        draft: Draft;
        onupdated: (next: Draft, reload?: boolean) => void;
        oninsert?: (assets: Asset[], index: number) => void;
        onbusychange?: (busy: boolean) => void;
        referenceDocument?: ArticleDocument;
        readonly?: boolean;
    } = $props();
    const uid = $props.id();
    const categories: AssetCategory[] = ["sandbox", "diagram", "photo", "waypoint"];
    const categoryKeys = {
        sandbox: "operations-category-sandbox",
        diagram: "operations-category-diagram",
        photo: "operations-category-photo",
        waypoint: "operations-category-waypoint",
    } as const;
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
    const selected = $derived(draft.assets.find((asset) => asset.id === selectedId));
    const document = $derived(referenceDocument ?? draft.document);
    const references = $derived(referencedAssetIds(document));
    const points = $derived(document.blocks.filter((block) => block.type === "waypoint"));
    const insertion = $derived(selectedAssets(draft.assets, checkedIds));
    const visible = $derived(
        draft.assets.filter(
            (asset) =>
                (categoryFilter === "all" || asset.category === categoryFilter) &&
                `${asset.title} ${asset.filename}`.toLocaleLowerCase().includes(search.toLocaleLowerCase())
        )
    );

    $effect(() => {
        onbusychange?.(busy);
    });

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
        checkedIds = checkedIds.includes(id) ? checkedIds.filter((value) => value !== id) : [...checkedIds, id];
    }

    function insertSelected() {
        if (disabled || !insertion.length) return;
        if (document.blocks.length >= 100) {
            errorKey = "operations-block-limit";
            return;
        }
        const index = document.blocks.findIndex((block) => block.id === beforeBlock);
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
            if (!mediaFileIsSupported(file)) {
                errorKey = "operations-media-type-error";
                return;
            }
            if (file.size > 20 * 1024 * 1024) {
                errorKey = "operations-media-size-error";
                return;
            }
        }
        uploadQueue = files;
        queuedCategory = uploadCategory;
        await processUploads();
    }

    async function processUploads() {
        if (disabled || !uploadQueue.length) return;
        busy = true;
        errorKey = "";
        notice = "";
        let current = draft;
        try {
            while (uploadQueue.length) {
                const file = uploadQueue[0];
                const next = await uploadAsset(
                    current,
                    current.revision,
                    file,
                    queuedCategory,
                    file.name.replace(/\.[^.]+$/, ""),
                    ""
                );
                current = next;
                onupdated(next);
                uploadQueue = uploadQueue.slice(1);
            }
            notice = "operations-upload-complete";
        } catch (cause) {
            errorKey = operationsErrorKey(cause);
        } finally {
            busy = false;
        }
    }

    async function refreshLibrary() {
        if (disabled) return;
        busy = true;
        errorKey = "";
        notice = "";
        try {
            const latest = await readDraft(draft);
            // A refresh adopts the full server draft. Never attach a new
            // revision to stale article text in the inline editor.
            onupdated(latest, true);
            checkedIds = selectedAssets(latest.assets, checkedIds).map((asset) => asset.id);
            if (!latest.document.blocks.some((block) => block.id === beforeBlock)) beforeBlock = "";
            notice = "operations-reloaded";
        } catch (cause) {
            errorKey = operationsErrorKey(cause);
        } finally {
            busy = false;
        }
    }

    async function saveMetadata() {
        if (!selected || disabled) return;
        busy = true;
        errorKey = "";
        notice = "";
        try {
            const next = await updateAsset(draft, selected.id, {
                revision: draft.revision,
                category,
                title,
                caption,
                waypoint,
            });
            onupdated(next);
            notice = "operations-media-saved";
        } catch (cause) {
            errorKey = operationsErrorKey(cause);
        } finally {
            busy = false;
        }
    }

    async function removeSelected() {
        if (!selected || disabled || references.has(selected.id)) return;
        busy = true;
        errorKey = "";
        notice = "";
        try {
            const id = selected.id;
            const next = await deleteAsset(draft, id, draft.revision);
            onupdated(next);
            checkedIds = checkedIds.filter((value) => value !== id);
            selectedId = "";
            notice = "operations-media-deleted";
        } catch (cause) {
            errorKey = operationsErrorKey(cause);
        } finally {
            busy = false;
        }
    }
</script>

<section class="space-y-5" aria-label={$_("operations-media-library")}>
    {#if errorKey}<Alert variant="destructive" class="justify-items-start gap-3">
            <p>{$_(errorKey)}</p>
            {#if conflict}<p class="text-sm">{$_("operations-media-conflict-help")}</p>
                <Button variant="outline" {disabled} onclick={refreshLibrary}>{$_("operations-discard-reload")}</Button>{/if}
        </Alert>{/if}
    {#if uploadQueue.length && !busy}<div class="flex flex-wrap items-center gap-3 rounded-lg border border-border p-4">
            <p class="text-sm">{$_("operations-upload-remaining", { values: { count: uploadQueue.length } })}</p>
            <Button variant="outline" disabled={disabled || conflict} onclick={processUploads}>
                {$_("operations-retry-upload")}
            </Button>
        </div>{/if}
    {#if notice}<p role="status" class="text-sm">{$_(notice)}</p>{/if}
    <div class="flex flex-wrap items-end gap-4">
        <div class="min-w-0 space-y-2">
            <Label for={`${uid}-upload-category`}>{$_("operations-upload-category")}</Label><NativeSelect.Root
                id={`${uid}-upload-category`}
                bind:value={uploadCategory}
                {disabled}
                class="w-full"
            >
                {#each categories as item}<NativeSelect.Option value={item}>
                        {$_(categoryKeys[item])}
                    </NativeSelect.Option>{/each}
            </NativeSelect.Root>
        </div>
        <Label
            class={cn(
                buttonVariants({ variant: "default" }),
                "relative min-h-11 cursor-pointer focus-within:ring-2 focus-within:ring-ring md:min-h-9",
                disabled && "opacity-50"
            )}
        >
            <Upload />{busy ? $_("operations-uploading") : $_("operations-upload-media")}
            <Input
                class="sr-only"
                type="file"
                accept="image/jpeg,image/png,image/webp,image/svg+xml,.jpg,.jpeg,.png,.webp,.svg"
                multiple
                {disabled}
                onchange={chooseFiles}
                aria-label={$_("operations-upload-media")}
            />
        </Label>
        <p class="max-w-lg text-sm text-muted-foreground">{$_("operations-media-formats")}</p>
    </div>
    <div class="flex flex-wrap gap-2" aria-label={$_("operations-category-filter")}>
        <Button
            variant={categoryFilter === "all" ? "secondary" : "outline"}
            aria-pressed={categoryFilter === "all"}
            onclick={() => (categoryFilter = "all")}
        >
            {$_("operations-all")} ({draft.assets.length})
        </Button>
        {#each categories as item}<Button
                variant={categoryFilter === item ? "secondary" : "outline"}
                aria-pressed={categoryFilter === item}
                onclick={() => (categoryFilter = item)}
            >
                {$_(categoryKeys[item])} ({draft.assets.filter((asset) => asset.category === item).length})
            </Button>{/each}
    </div>
    <div class="min-w-0 space-y-2">
        <Label for={`${uid}-search`}>{$_("operations-search-media")}</Label><Input
            id={`${uid}-search`}
            type="search"
            bind:value={search}
        />
    </div>
    <div class="grid min-w-0 gap-5 xl:grid-cols-[minmax(0,1fr)_18rem]">
        <div class="min-w-0">
            {#if visible.length === 0}
                <Empty.Root class="border-border bg-card">
                    <Empty.Media variant="icon"><Images /></Empty.Media><Empty.Description>
                        {draft.assets.length ? $_("operations-no-matching-media") : $_("operations-no-media")}
                    </Empty.Description>
                </Empty.Root>
            {:else}
                <div class="grid min-w-0 grid-cols-1 gap-4 sm:grid-cols-2 2xl:grid-cols-3">
                    {#each visible as asset (asset.id)}
                        <article
                            class="min-w-0 rounded-xl border border-border bg-card p-3 ring-primary"
                            class:ring-2={selectedId === asset.id}
                        >
                            <Button
                                type="button"
                                variant="ghost"
                                class="block h-auto w-full min-w-0 p-0 text-left whitespace-normal hover:bg-transparent"
                                onclick={() => (selectedId = asset.id)}
                                aria-pressed={selectedId === asset.id}
                            >
                                <div
                                    class="mb-3 flex aspect-video items-center justify-center overflow-hidden rounded-lg bg-input-background"
                                >
                                    {#if !failedImages[asset.id]}<img
                                            src={asset.url}
                                            alt={asset.title || asset.filename}
                                            loading="lazy"
                                            class="h-full w-full object-contain"
                                            onerror={() => (failedImages[asset.id] = true)}
                                        />{:else}<Images class="text-muted-foreground" />{/if}
                                </div>
                                <p class="wrap-anywhere font-semibold">{asset.title || asset.filename}</p>
                                <p class="mt-1 wrap-anywhere text-sm text-muted-foreground">
                                    {$_(categoryKeys[asset.category])} · {asset.filename.split(".").pop()?.toUpperCase()}
                                </p>
                            </Button>
                            {#if oninsert}<Label class="mt-3 flex min-h-11 items-center gap-2 text-sm">
                                    <Checkbox
                                        checked={checkedIds.includes(asset.id)}
                                        {disabled}
                                        onCheckedChange={() => toggleChecked(asset.id)}
                                    />{$_("operations-select-for-insertion")}
                                </Label>{/if}
                        </article>
                    {/each}
                </div>
            {/if}
        </div>
        <aside class="min-w-0 self-start rounded-xl border border-border bg-card p-4">
            <h3 class="text-xl font-semibold">{$_("operations-media-info")}</h3>
            {#if selected}
                <p class="mt-3 break-all text-sm text-muted-foreground">{selected.filename}</p>
                <fieldset {disabled} class="mt-4 space-y-4">
                    <div class="min-w-0 space-y-2">
                        <Label for={`${uid}-title`}>{$_("operations-media-title")}</Label><Input
                            id={`${uid}-title`}
                            bind:value={title}
                            maxlength={240}
                        />
                    </div>
                    <div class="min-w-0 space-y-2">
                        <Label for={`${uid}-category`}>{$_("operations-category")}</Label><NativeSelect.Root
                            id={`${uid}-category`}
                            bind:value={category}
                            class="w-full"
                        >
                            {#each categories as item}<NativeSelect.Option value={item}>
                                    {$_(categoryKeys[item])}
                                </NativeSelect.Option>{/each}
                        </NativeSelect.Root>
                    </div>
                    <div class="min-w-0 space-y-2">
                        <Label for={`${uid}-caption`}>{$_("operations-caption")}</Label><Textarea
                            id={`${uid}-caption`}
                            bind:value={caption}
                            maxlength={2000}
                            rows={3}
                        />
                    </div>
                    <div class="min-w-0 space-y-2">
                        <Label for={`${uid}-waypoint`}>{$_("operations-linked-point")}</Label><NativeSelect.Root
                            id={`${uid}-waypoint`}
                            bind:value={waypoint}
                            class="w-full"
                        >
                            <NativeSelect.Option value="">
                                {$_("operations-no-linked-point")}
                            </NativeSelect.Option>{#each points as point}<NativeSelect.Option value={point.id}>
                                    {point.point?.name || point.title || $_("operations-block-point")}
                                </NativeSelect.Option>{/each}{#if waypoint && !points.some((point) => point.id === waypoint)}<NativeSelect.Option
                                    value={waypoint}
                                >
                                    {waypoint}
                                </NativeSelect.Option>{/if}
                        </NativeSelect.Root>
                    </div>
                    <Button type="button" class="w-full" onclick={saveMetadata}>{$_("operations-save-media")}</Button>
                    <Button
                        type="button"
                        variant="outline"
                        class="w-full"
                        disabled={disabled || references.has(selected.id)}
                        onclick={removeSelected}
                    >
                        {$_("operations-delete-media")}
                    </Button>
                </fieldset>
                {#if references.has(selected.id)}<p class="mt-3 text-sm text-muted-foreground">
                        {$_("operations-media-in-use")}
                    </p>{/if}
            {:else}<p class="mt-4 text-sm text-muted-foreground">{$_("operations-select-media-help")}</p>{/if}
        </aside>
    </div>
    {#if oninsert && draft.status !== "pending"}
        <div class="flex flex-wrap items-end gap-3">
            <div class="min-w-0 space-y-2">
                <Label for={`${uid}-position`}>{$_("operations-insert-position")}</Label><NativeSelect.Root
                    id={`${uid}-position`}
                    bind:value={beforeBlock}
                    {disabled}
                    class="w-full"
                >
                    <NativeSelect.Option value="">{$_("operations-insert-end")}</NativeSelect.Option>
                    {#each document.blocks as block, index (block.id)}
                        <NativeSelect.Option value={block.id}>
                            {$_("operations-insert-before", {
                                values: { number: index + 1, title: block.title || block.point?.name || "" },
                            })}
                        </NativeSelect.Option>
                    {/each}
                </NativeSelect.Root>
            </div>
            <Button type="button" disabled={disabled || !insertion.length} onclick={insertSelected}>
                {$_("operations-insert-selected")}
            </Button>
        </div>
    {/if}
</section>
