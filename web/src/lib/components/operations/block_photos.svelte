<script lang="ts">
    import { _ } from "svelte-i18n";
    import ArrowLeft from "@lucide/svelte/icons/arrow-left";
    import ArrowRight from "@lucide/svelte/icons/arrow-right";
    import X from "@lucide/svelte/icons/x";
    import ImagePlus from "@lucide/svelte/icons/image-plus";
    import { Button, buttonVariants } from "#lib/components/ui/button/index.ts";
    import { Label } from "#lib/components/ui/label/index.ts";
    import { publicationAssetURL } from "#lib/components/publishing/article_view.ts";
    import type { Asset } from "#lib/models/operations.ts";
    import { moveImage, selectedAssets } from "./editor_state";
    let {
        ids = $bindable(),
        assets,
        disabled,
        onupload,
    }: {
        ids?: string[];
        assets: Asset[];
        disabled: boolean;
        onupload?: (files: File[]) => void;
    } = $props();
    const chosen = $derived(selectedAssets(assets, ids ?? []));
    const available = $derived(assets.filter((asset) => !ids?.includes(asset.id)));
    let failed = $state<Record<string, boolean>>({});
</script>

{#snippet image(asset: Asset)}
    {@const url = publicationAssetURL(asset)}
    {#if url && !failed[asset.id]}<img
            src={url}
            alt={asset.title || asset.filename}
            loading="lazy"
            class="aspect-[4/3] w-full rounded-md bg-muted object-cover"
            onerror={() => (failed[asset.id] = true)}
        />
    {:else}<span class="text-xs text-muted-foreground">{$_("publishing-image-unavailable")}</span>{/if}
{/snippet}
<fieldset {disabled} class="min-w-0 space-y-2">
    <div class="flex flex-wrap items-center justify-between gap-2">
        <span class="text-sm font-medium">{$_("photos")} · {chosen.length}</span>
        {#if onupload}
            <Label
                class={buttonVariants({
                    variant: "outline",
                    size: "sm",
                    class: "relative cursor-pointer focus-within:ring-2 focus-within:ring-ring",
                })}
            >
                <ImagePlus />{$_("composer-upload-photo")}
                <input
                    class="sr-only"
                    type="file"
                    accept="image/jpeg,image/png,image/webp,image/svg+xml"
                    multiple
                    aria-label={$_("composer-upload-photo")}
                    onchange={(e) => {
                        const input = e.currentTarget;
                        onupload?.(Array.from(input.files ?? []));
                        input.value = "";
                    }}
                />
            </Label>
        {/if}
    </div>
    {#if chosen.length}
        <div class="grid grid-cols-2 gap-2">
            {#each chosen as asset, i (asset.id)}
                {@const name = asset.title || asset.filename}
                <figure class="min-w-0 rounded-lg border border-border p-1.5">
                    {@render image(asset)}
                    <div class="flex items-center gap-1">
                        {#each [-1, 1] as direction}
                            <Button
                                size="icon-sm"
                                variant="outline"
                                disabled={disabled || i + direction < 0 || i + direction >= chosen.length}
                                aria-label={$_(direction < 0 ? "operations-image-earlier" : "operations-image-later", {
                                    values: { name },
                                })}
                                onclick={() => (ids = moveImage(ids ?? [], i, direction < 0 ? -1 : 1))}
                            >
                                {#if direction < 0}<ArrowLeft />{:else}<ArrowRight />{/if}
                            </Button>
                        {/each}
                        <Button
                            class="ml-auto"
                            size="icon-sm"
                            variant="ghost"
                            aria-label={`${$_("remove")} · ${name}`}
                            onclick={() => (ids = ids?.filter((id) => id !== asset.id))}
                        >
                            <X />
                        </Button>
                    </div>
                    <figcaption class="my-1 truncate text-xs" title={name}>{name}</figcaption>
                </figure>
            {/each}
        </div>
    {/if}
    {#if available.length}
        <details class="text-sm">
            <summary class="cursor-pointer py-1 text-accent-foreground">
                {$_("composer-library")} · {available.length}
            </summary>
            <div class="mt-2 grid grid-cols-3 gap-2">
                {#each available as asset (asset.id)}
                    <button
                        type="button"
                        class="min-w-0 cursor-pointer rounded-lg border border-border p-1 text-left hover:bg-muted"
                        disabled={disabled || chosen.length >= 99}
                        onclick={() => (ids = [...(ids ?? []), asset.id])}
                    >
                        {@render image(asset)}<span class="block truncate text-xs">{asset.title || asset.filename}</span>
                    </button>
                {/each}
            </div>
        </details>
    {/if}
</fieldset>
