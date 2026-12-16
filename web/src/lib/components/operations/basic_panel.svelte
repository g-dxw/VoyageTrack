<script lang="ts">
    import { _ } from "svelte-i18n";
    import ImagePlus from "@lucide/svelte/icons/image-plus";
    import Images from "@lucide/svelte/icons/images";
    import { Button } from "#lib/components/ui/button/index.ts";
    import { Input } from "#lib/components/ui/input/index.ts";
    import { Textarea } from "#lib/components/ui/textarea/index.ts";
    import { Label } from "#lib/components/ui/label/index.ts";
    import * as NativeSelect from "#lib/components/ui/native-select/index.ts";
    import CategoryPicker from "#lib/components/trail/category_picker.svelte";
    import type { ArticleDocument, Draft } from "#lib/models/operations.ts";
    import { publicationAssetURL } from "#lib/components/publishing/article_view.ts";
    let {
        name = $bindable(),
        content = $bindable(),
        draft,
        disabled,
        onmedia,
        onlibrary,
    }: {
        name: string;
        content: ArticleDocument;
        draft: Draft;
        disabled: boolean;
        onmedia: () => void;
        onlibrary: () => void;
    } = $props();
    const uid = $props.id();
    type Details = NonNullable<ArticleDocument["details"]>;
    const details: Details = $derived(
        content.details ?? { location: "", difficulty: "", category: "", subcategory: "", tags: [] }
    );
    const cover = $derived(draft.assets.find((asset) => asset.id === content.coverAssetId));
    const src = $derived(publicationAssetURL(cover));
    let failed = $state("");
    function update(patch: Partial<Details>) {
        if (!disabled) content.details = { ...details, ...patch };
    }
</script>

<fieldset class="h-full min-w-0 space-y-4 overflow-y-auto overscroll-contain p-4" {disabled}>
    <div class="space-y-2">
        <Label for={`${uid}-name`}>{$_("operations-trail-name")}</Label>
        <Input id={`${uid}-name`} class="h-9" bind:value={name} maxlength={255} />
    </div>
    <div class="space-y-2">
        <Label for={`${uid}-summary`}>{$_("operations-summary")}</Label>
        <Textarea
            id={`${uid}-summary`}
            class="min-h-24"
            bind:value={content.summary}
            maxlength={4000}
            rows={3}
            placeholder={$_("composer-summary-hint")}
        />
    </div>
    <div class="flex min-w-0 items-center gap-3">
        <button
            type="button"
            class="grid h-20 w-24 shrink-0 cursor-pointer place-items-center overflow-hidden rounded-lg border border-border border-dashed bg-muted text-muted-foreground hover:text-accent-foreground"
            onclick={onmedia}
            aria-label={$_("composer-cover-pick")}
        >
            {#if src && failed !== src}<img
                    class="h-full w-full object-cover"
                    {src}
                    alt={cover?.title || cover?.filename}
                    onerror={() => (failed = src)}
                />{:else}<ImagePlus class="size-6" />{/if}
        </button>
        <div class="min-w-0 flex-1 space-y-2">
            <Label for={`${uid}-cover`}>{$_("operations-cover-optional")}</Label>
            <NativeSelect.Root id={`${uid}-cover`} bind:value={content.coverAssetId} class="w-full" {disabled}>
                <NativeSelect.Option value="">{$_("operations-no-cover")}</NativeSelect.Option>
                {#each draft.assets as asset}<NativeSelect.Option value={asset.id}>
                        {asset.title || asset.filename}
                    </NativeSelect.Option>{/each}
            </NativeSelect.Root>
        </div>
    </div>
    <div class="flex flex-wrap gap-2">
        <Button {disabled} variant="outline" onclick={onmedia}><Images />{$_("operations-upload-and-insert")}</Button>
        {#if !draft.personal}<Button variant="ghost" {disabled} onclick={onlibrary}>
                {$_("operations-open-media-library")}
            </Button>{/if}
    </div>
    <div class="grid grid-cols-2 items-end gap-3 border-t border-border pt-4">
        <div class="min-w-0 space-y-2">
            <Label for={`${uid}-location`}>{$_("location")}</Label>
            <Input
                id={`${uid}-location`}
                value={details.location}
                maxlength={255}
                oninput={(e) => update({ location: e.currentTarget.value })}
            />
        </div>
        <div class="min-w-0 space-y-2">
            <Label for={`${uid}-difficulty`}>{$_("difficulty")}</Label>
            <NativeSelect.Root
                class="w-full"
                id={`${uid}-difficulty`}
                value={details.difficulty}
                onchange={(e) => update({ difficulty: e.currentTarget.value as Details["difficulty"] })}
            >
                <NativeSelect.Option value="">{$_("no-difficulty")}</NativeSelect.Option>
                {#each ["easy", "moderate", "difficult"] as level}<NativeSelect.Option value={level}>
                        {$_(level)}
                    </NativeSelect.Option>{/each}
            </NativeSelect.Root>
        </div>
    </div>
    <div class="min-w-0 text-sm" inert={disabled}>
        <CategoryPicker
            loadData
            fixedDropdown
            currentCategoryId={details.category}
            value={details.subcategory
                ? `subcategory:${details.subcategory}`
                : details.category
                  ? `category:${details.category}`
                  : ""}
            onchange={(selection) => update(selection)}
        />
    </div>
    <div class="space-y-2">
        <Label for={`${uid}-tags`}>{$_("tags")}</Label>
        <Input
            id={`${uid}-tags`}
            value={details.tags.join("，")}
            placeholder={$_("composer-tags")}
            onchange={(e) =>
                update({
                    tags: [
                        ...new Set(
                            e.currentTarget.value
                                .split(/[,，]/)
                                .map((v) => v.trim())
                                .filter(Boolean)
                        ),
                    ],
                })}
        />
    </div>
</fieldset>
