<script lang="ts">
    import { _ } from "svelte-i18n";
    import { tick } from "svelte";
    import ChevronLeft from "@lucide/svelte/icons/chevron-left";
    import ChevronRight from "@lucide/svelte/icons/chevron-right";
    import ArrowLeft from "@lucide/svelte/icons/arrow-left";
    import MapPinPlus from "@lucide/svelte/icons/map-pin-plus";
    import MapPin from "@lucide/svelte/icons/map-pin";
    import Crosshair from "@lucide/svelte/icons/crosshair";
    import Search from "@lucide/svelte/icons/search";
    import ImagePlus from "@lucide/svelte/icons/image-plus";
    import Trash from "@lucide/svelte/icons/trash-2";
    import Eye from "@lucide/svelte/icons/eye";
    import EyeOff from "@lucide/svelte/icons/eye-off";
    import { Button, buttonVariants } from "#lib/components/ui/button/index.ts";
    import { Input } from "#lib/components/ui/input/index.ts";
    import { Label } from "#lib/components/ui/label/index.ts";
    import Editor from "#lib/components/base/editor.svelte";
    import { pointIcons, type ArticleDocument, type Asset, type Point } from "#lib/models/operations.ts";
    import { formatDistance, formatElevation } from "#lib/util/format_util.ts";
    import { sanitizeHTML } from "#lib/util/sanitize_html.ts";
    import { publicationAssetURL } from "#lib/components/publishing/article_view.ts";
    import { located, metres, type WaypointBlock, type WaypointRow } from "./route_geometry";
    import BlockPhotos from "./block_photos.svelte";

    let {
        content = $bindable(),
        assets,
        rows,
        selectedId,
        disabled,
        locked,
        picking,
        onselect,
        onpick,
        onphotos,
        onremove,
        onmerge,
    }: {
        content: ArticleDocument;
        assets: Asset[];
        rows: WaypointRow[];
        selectedId: string;
        disabled: boolean;
        locked: boolean;
        picking: boolean;
        onselect: (id: string) => void;
        onpick: (move: boolean) => void;
        onphotos: (files: File[], block?: WaypointBlock) => void;
        onremove: (id: string) => void;
        onmerge: (source: WaypointBlock, target: WaypointBlock) => void;
    } = $props();
    const uid = $props.id();
    let search = $state("");
    let pending = $state<"delete" | "merge" | null>(null);
    const visible = $derived(
        rows.filter(({ block }) =>
            `${block.point.name} ${block.title}`.toLocaleLowerCase().includes(search.trim().toLocaleLowerCase())
        )
    );
    const index = $derived(rows.findIndex((row) => row.block.id === selectedId));
    const selected = $derived(rows[index]);
    const nearby = $derived.by(() => {
        const p = selected?.block.point;
        if (!p || !located(p)) return;
        return rows.find(({ block }) => block.id !== selectedId && located(block.point) && metres(p, block.point) <= 30)
            ?.block;
    });
    function rename(block: WaypointBlock, name: string) {
        if (block.title === block.point.name) block.title = name;
        block.point.name = name;
    }
    function coordinate(p: Point, field: "lat" | "lon" | "distance", input: HTMLInputElement) {
        if (field !== "distance") delete p.distance;
        if (input.value === "") delete p[field];
        else p[field] = input.valueAsNumber;
    }
    let panel = $state<HTMLDivElement>();
    let previous = "";
    $effect(() => {
        const id = selectedId;
        pending = null;
        void tick().then(() => {
            if (!panel) return;
            panel.scrollTop = 0;
            if (!id && previous)
                panel.querySelectorAll<HTMLElement>("[data-row]").forEach((el) => {
                    if (el.dataset.row === previous) panel!.scrollTop = Math.max(0, el.offsetTop - panel!.clientHeight / 2);
                });
            previous = id;
        });
    });
</script>

{#snippet distance(row: WaypointRow)}
    <span class="flex min-w-0 flex-wrap gap-x-2 text-xs text-muted-foreground tabular-nums">
        {#if !located(row.block.point)}{$_("composer-unlocated")}
        {:else if row.distance != null}{formatDistance(row.distance)}
        {:else}{row.block.point.lat.toFixed(4)}, {row.block.point.lon.toFixed(4)}{/if}
        {#if row.elevation != null}<span>· {$_("elevation")} {formatElevation(row.elevation)}</span>{/if}
    </span>
{/snippet}

<div class="flex h-full min-h-0 flex-col" data-testid="waypoint-panel">
    {#if !selected}
        <div class="space-y-3 border-b border-border p-4">
            <div class="flex flex-wrap items-center justify-between gap-2">
                <h2 class="font-semibold">
                    {$_("composer-points")} <span class="ml-1 text-sm text-muted-foreground">{rows.length}</span>
                </h2>
                {#if !locked}
                    <Button class="h-9" disabled={disabled || content.blocks.length >= 100} onclick={() => onpick(false)}>
                        <MapPinPlus />{$_("operations-add-point")}
                    </Button>
                {/if}
            </div>
            <div class="flex min-w-0 items-center gap-2">
                <div class="relative min-w-0 flex-1">
                    <Search
                        class="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground"
                    />
                    <Input
                        type="search"
                        class="h-9 pl-8"
                        bind:value={search}
                        aria-label={$_("composer-search")}
                        placeholder={$_("composer-search")}
                    />
                </div>
                {#if !locked}
                    <Label
                        class={buttonVariants({
                            variant: "outline",
                            class: "relative h-9 cursor-pointer focus-within:ring-2 focus-within:ring-ring",
                        })}
                    >
                        <ImagePlus />{$_("composer-photo-points")}
                        <input
                            class="sr-only"
                            {disabled}
                            type="file"
                            accept="image/jpeg,image/png,image/webp"
                            multiple
                            aria-label={$_("composer-photo-points")}
                            onchange={(e) => {
                                const input = e.currentTarget;
                                onphotos(Array.from(input.files ?? []));
                                input.value = "";
                            }}
                        />
                    </Label>
                {/if}
            </div>
            {#if content.blocks.length >= 100}<p class="text-xs text-muted-foreground">
                    {$_("operations-block-limit")}
                </p>{/if}
        </div>
    {:else}
        <div class="flex items-center justify-between gap-1 border-b border-border px-3 py-2.5">
            <Button variant="ghost" onclick={() => onselect("")}><ArrowLeft />{$_("composer-list")}</Button>
            <div class="flex items-center gap-1">
                <span class="mr-1 text-xs tabular-nums text-muted-foreground">{index + 1} / {rows.length}</span>
                <Button
                    size="icon"
                    variant="outline"
                    aria-label={$_("composer-previous")}
                    disabled={index === 0}
                    onclick={() => onselect(rows[index - 1].block.id)}
                >
                    <ChevronLeft />
                </Button>
                <Button
                    size="icon"
                    variant="outline"
                    aria-label={$_("composer-next")}
                    disabled={index === rows.length - 1}
                    onclick={() => onselect(rows[index + 1].block.id)}
                >
                    <ChevronRight />
                </Button>
            </div>
        </div>
    {/if}
    <div class="relative min-h-0 min-w-0 flex-1 overflow-y-auto overscroll-contain" bind:this={panel}>
        {#if selected}
            {#key selected.block.id}
                {@const block = selected.block}
                {@const point = block.point}
                <div class="min-w-0 space-y-4 p-4">
                    <div class="flex items-center gap-2.5">
                        <span class="pin selected">{selected.number || "–"}</span>
                        <div class="min-w-0 flex-1">{@render distance(selected)}</div>
                        {#if !locked}<Button variant="outline" size="sm" {disabled} onclick={() => onpick(true)}>
                                <Crosshair />{$_(picking ? "cancel" : "composer-relocate")}
                            </Button>{/if}
                    </div>
                    <div class="space-y-1.5">
                        <Label for={`${uid}-name`}>{$_("operations-point-name")}</Label>
                        <Input
                            id={`${uid}-name`}
                            {disabled}
                            maxlength={255}
                            class="h-9"
                            value={point.name}
                            placeholder={$_("composer-name-placeholder")}
                            oninput={(e) => rename(block, e.currentTarget.value)}
                        />
                    </div>
                    <fieldset class="min-w-0" {disabled}>
                        <legend class="mb-2 text-sm font-medium">{$_("composer-type")}</legend>
                        <div class="flex flex-wrap gap-1.5">
                            {#each pointIcons as icon}
                                {@const active = (point.icon || "location-dot") === icon}
                                <Button
                                    size="sm"
                                    class="h-8"
                                    variant={active ? "secondary" : "outline"}
                                    aria-pressed={active}
                                    onclick={() => (point.icon = icon)}
                                >
                                    <i class={`fa fa-${icon} text-xs`} aria-hidden="true"></i>{$_(`composer-icon-${icon}`)}
                                </Button>
                            {/each}
                        </div>
                    </fieldset>
                    <BlockPhotos
                        bind:ids={block.assetIds}
                        {assets}
                        {disabled}
                        onupload={locked ? undefined : (files) => onphotos(files, block)}
                    />
                    {#if locked}<div class="prose wrap-anywhere dark:prose-invert">
                            {@html sanitizeHTML(point.description)}
                        </div>
                    {:else}<div class="rich" inert={disabled}>
                            <Editor
                                bind:value={point.description}
                                label={$_("operations-point-description")}
                                extraClasses="min-h-24"
                            />
                        </div>{/if}
                    <details class="border-y border-border py-3 text-sm" open={!located(point)}>
                        <summary class="cursor-pointer font-medium">{$_("composer-coords")}</summary>
                        <fieldset {disabled} class="mt-3 grid min-w-0 grid-cols-2 gap-3">
                            {#each ["lat", "lon", "distance"] as field}
                                {@const key = field as "lat" | "lon" | "distance"}
                                <div class={key === "distance" ? "col-span-2 space-y-1.5" : "min-w-0 space-y-1.5"}>
                                    <Label for={`${uid}-${key}`}>
                                        {$_(
                                            key === "lat"
                                                ? "operations-latitude"
                                                : key === "lon"
                                                  ? "operations-longitude"
                                                  : "operations-point-distance"
                                        )}
                                    </Label>
                                    <Input
                                        id={`${uid}-${key}`}
                                        type="number"
                                        min={key === "distance" ? 0 : key === "lon" ? -180 : -90}
                                        max={key === "distance" ? undefined : key === "lon" ? 180 : 90}
                                        step="any"
                                        value={point[key]}
                                        oninput={(e) => coordinate(point, key, e.currentTarget)}
                                    />
                                </div>
                            {/each}
                            <div class="col-span-2 space-y-1.5">
                                <Label for={`${uid}-title`}>{$_("operations-section-title")}</Label><Input
                                    id={`${uid}-title`}
                                    maxlength={255}
                                    bind:value={block.title}
                                    placeholder={point.name}
                                />
                            </div>
                        </fieldset>
                    </details>
                    {#if !locked}
                        <div class="flex flex-wrap items-center gap-2">
                            <Button variant="outline" {disabled} onclick={() => (point.hidden = !point.hidden)}>
                                {#if point.hidden}<Eye />{:else}<EyeOff />{/if}{$_(
                                    point.hidden ? "composer-show" : "composer-hide"
                                )}
                            </Button>
                            {#if nearby}<Button variant="outline" {disabled} onclick={() => (pending = "merge")}>
                                    {$_("composer-merge")}
                                </Button>{/if}
                        </div>
                        {#if point.hidden}<p class="text-xs text-muted-foreground">{$_("composer-hidden-help")}</p>{/if}
                    {/if}
                </div>
            {/key}
        {:else}
            <ol class="divide-y divide-border px-2" data-testid="waypoint-list">
                {#each visible as row (row.block.id)}
                    {@const point = row.block.point}
                    {@const src = publicationAssetURL(assets.find((asset) => asset.id === row.block.assetIds?.[0]))}
                    <li data-row={row.block.id}>
                        <button
                            type="button"
                            class="group flex w-full cursor-pointer items-center gap-3 rounded-lg px-2 py-3 text-left hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring"
                            onclick={() => onselect(row.block.id)}
                        >
                            <span class="pin">{row.number || "–"}</span>
                            <span class="min-w-0 flex-1 space-y-1">
                                <span class="block truncate text-sm font-medium">
                                    {#if point.icon}<i
                                            class={`fa fa-${point.icon} mr-1.5 text-xs text-muted-foreground`}
                                            aria-hidden="true"
                                        ></i>{/if}{point.name || row.block.title || $_("composer-unnamed")}
                                </span>
                                {@render distance(row)}
                            </span>
                            {#if point.hidden}<EyeOff class="size-4 text-muted-foreground" />{/if}
                            {#if src}<img
                                    class="size-10 shrink-0 rounded-lg object-cover"
                                    alt=""
                                    {src}
                                    loading="lazy"
                                />{/if}
                            <ChevronRight
                                class="size-4 shrink-0 text-muted-foreground/60 group-hover:text-accent-foreground"
                            />
                        </button>
                    </li>
                {:else}
                    <li class="flex flex-col items-center gap-3 px-6 py-10 text-center text-sm text-muted-foreground">
                        <MapPin class="size-7" />{$_(
                            search ? "no-results" : locked ? "composer-none" : "composer-point-help"
                        )}
                    </li>
                {/each}
            </ol>
        {/if}
    </div>
    {#if selected && !locked}
        <div class="border-t border-border p-3">
            {#if pending}
                <p class="mb-2 text-sm wrap-anywhere">
                    {pending === "delete"
                        ? $_("composer-delete-confirm")
                        : $_("composer-merge-confirm", { values: { name: nearby?.point.name || $_("composer-unnamed") } })}
                </p>
                <div class="flex justify-end gap-2">
                    <Button variant="outline" onclick={() => (pending = null)}>{$_("cancel")}</Button>
                    <Button
                        {disabled}
                        variant={pending === "delete" ? "destructive" : "default"}
                        onclick={() => {
                            if (pending === "delete") onremove(selected.block.id);
                            else if (nearby) onmerge(selected.block, nearby);
                            pending = null;
                        }}
                    >
                        {$_(pending === "delete" ? "delete" : "composer-merge")}
                    </Button>
                </div>
            {:else}
                <div class="flex items-center justify-between">
                    <Button {disabled} variant="ghost" class="text-destructive" onclick={() => (pending = "delete")}>
                        <Trash />{$_("composer-delete")}
                    </Button><Button {disabled} onclick={() => onselect("")}>{$_("composer-done")}</Button>
                </div>
            {/if}
        </div>
    {/if}
</div>

<style>
    .pin {
        display: grid;
        place-items: center;
        width: 1.75rem;
        height: 1.75rem;
        flex: none;
        font-weight: 650;
        font-size: 0.8rem;
        background: var(--color-muted);
        border-radius: 50%;
        font-variant-numeric: tabular-nums;
    }
    .selected,
    button:hover .pin {
        color: white;
        background: var(--color-primary);
    }
</style>
