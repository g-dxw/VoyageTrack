<script lang="ts">
    import { _ } from "svelte-i18n";
    import { tick } from "svelte";
    import ArrowUp from "@lucide/svelte/icons/arrow-up";
    import ArrowDown from "@lucide/svelte/icons/arrow-down";
    import MapPin from "@lucide/svelte/icons/map-pin";
    import Trash from "@lucide/svelte/icons/trash-2";
    import { Button } from "#lib/components/ui/button/index.ts";
    import { Input } from "#lib/components/ui/input/index.ts";
    import { Label } from "#lib/components/ui/label/index.ts";
    import Editor from "#lib/components/base/editor.svelte";
    import { sanitizeHTML } from "#lib/util/sanitize_html.ts";
    import type { ArticleDocument, Asset, ContentBlock } from "#lib/models/operations.ts";
    import { moveBlock, newContentBlock } from "./editor_state";
    import BlockPhotos from "./block_photos.svelte";

    let {
        content = $bindable(),
        assets,
        disabled,
        locked,
        onmedia,
        onselect,
        onphotos,
    }: {
        content: ArticleDocument;
        assets: Asset[];
        disabled: boolean;
        locked: boolean;
        onmedia: () => void;
        onselect: (id: string) => void;
        onphotos: (files: File[], block: ContentBlock) => void;
    } = $props();
    const uid = $props.id();
    let removing = $state("");
    async function add() {
        const block = newContentBlock(crypto.randomUUID(), "text", $_("operations-new-section"));
        content.blocks.push(block);
        await tick();
        const field = document.getElementById(`${uid}-${block.id}`) as HTMLInputElement | null;
        field?.focus();
        field?.select();
    }
</script>

<div class="flex h-full min-h-0 flex-col">
    <div class="border-b border-border p-3">
        <div class="flex flex-wrap gap-2">
            <Button variant="outline" disabled={disabled || content.blocks.length >= 100} onclick={add}>
                + {$_("operations-add-section")}
            </Button>
            <Button variant="outline" disabled={disabled || content.blocks.length >= 100} onclick={onmedia}>
                + {$_("operations-insert-media")}
            </Button>
        </div>
        <p class="mt-2 text-xs leading-5 text-muted-foreground">{$_("composer-order-help")}</p>
    </div>
    <div class="min-h-0 flex-1 divide-y divide-border overflow-y-auto overscroll-contain">
        {#each content.blocks as block, index (block.id)}
            {@const title =
                block.title ||
                block.point?.name ||
                $_(
                    block.type === "waypoint"
                        ? "composer-unnamed"
                        : block.type === "media"
                          ? "operations-block-media"
                          : "operations-block-text"
                )}
            <section
                id={`block-${block.id}`}
                class="min-w-0 space-y-3 px-3 py-2.5"
                data-testid={`operations-block-${block.type}`}
            >
                <div class="flex min-w-0 items-center gap-1">
                    {#if block.type === "waypoint"}
                        <button
                            type="button"
                            class="flex min-w-0 flex-1 cursor-pointer items-center gap-2 text-left text-sm hover:text-accent-foreground"
                            onclick={() => onselect(block.id)}
                        >
                            <MapPin class="size-4 shrink-0 text-muted-foreground" /><span class="truncate">{title}</span>
                        </button>
                    {:else}
                        <span class="min-w-0 flex-1 text-sm font-medium">
                            {$_(block.type === "media" ? "operations-block-media" : "operations-block-text")}
                        </span>
                    {/if}
                    <Button
                        size="icon-sm"
                        variant="ghost"
                        disabled={disabled || index === 0}
                        onclick={() => (content = moveBlock(content, block.id, -1))}
                        aria-label={`${$_("operations-move-up")}: ${title}`}
                    >
                        <ArrowUp />
                    </Button>
                    <Button
                        size="icon-sm"
                        variant="ghost"
                        disabled={disabled || index === content.blocks.length - 1}
                        onclick={() => (content = moveBlock(content, block.id, 1))}
                        aria-label={`${$_("operations-move-down")}: ${title}`}
                    >
                        <ArrowDown />
                    </Button>
                    {#if block.type !== "waypoint"}<Button
                            variant="ghost"
                            size="icon-sm"
                            {disabled}
                            onclick={() => (removing = block.id)}
                            aria-label={`${$_("operations-remove-block")}: ${title}`}
                        >
                            <Trash />
                        </Button>{/if}
                </div>
                {#if removing === block.id}
                    <div class="flex justify-end gap-2">
                        <Button variant="outline" onclick={() => (removing = "")}>{$_("cancel")}</Button><Button
                            variant="destructive"
                            {disabled}
                            onclick={() => {
                                content.blocks.splice(index, 1);
                                removing = "";
                            }}
                        >
                            {$_("operations-remove-block")}
                        </Button>
                    </div>
                {/if}
                {#if block.type !== "waypoint"}
                    <Label for={`${uid}-${block.id}`} class="sr-only">{$_("operations-section-title")}</Label>
                    <Input
                        id={`${uid}-${block.id}`}
                        bind:value={block.title}
                        {disabled}
                        maxlength={255}
                        placeholder={$_("operations-section-title")}
                    />
                    {#if block.type === "text"}
                        {#if locked}<div class="prose wrap-anywhere dark:prose-invert">
                                {@html sanitizeHTML(block.html ?? "")}
                            </div>
                        {:else}<div class="rich" inert={disabled}>
                                <Editor
                                    bind:value={block.html}
                                    label={$_("operations-section-body")}
                                    extraClasses="min-h-32"
                                />
                            </div>{/if}
                    {:else}
                        <BlockPhotos
                            bind:ids={block.assetIds}
                            {assets}
                            {disabled}
                            onupload={locked ? undefined : (files) => onphotos(files, block)}
                        />
                    {/if}
                {/if}
            </section>
        {:else}<p class="p-5 text-sm text-muted-foreground">{$_("operations-empty-article")}</p>{/each}
    </div>
</div>
