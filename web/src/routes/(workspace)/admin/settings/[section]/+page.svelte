<script lang="ts">
    import { refreshAll } from "$app/navigation";
    import { onMount, untrack } from "svelte";
    import { _, locale } from "svelte-i18n";
    import { Collapsible } from "bits-ui";
    import * as Card from "#lib/components/ui/card/index.ts";
    import * as NativeSelect from "#lib/components/ui/native-select/index.ts";
    import { Alert } from "#lib/components/ui/alert/index.ts";
    import { Button } from "#lib/components/ui/button/index.ts";
    import { Checkbox } from "#lib/components/ui/checkbox/index.ts";
    import { Input } from "#lib/components/ui/input/index.ts";
    import { Label } from "#lib/components/ui/label/index.ts";
    import Search, { type SearchItem } from "#lib/components/base/search.svelte";
    import ArrowUp from "@lucide/svelte/icons/arrow-up";
    import ArrowDown from "@lucide/svelte/icons/arrow-down";
    import ChevronDown from "@lucide/svelte/icons/chevron-down";
    import Plus from "@lucide/svelte/icons/plus";
    import Trash from "@lucide/svelte/icons/trash-2";
    import Check from "@lucide/svelte/icons/check";
    import { displayCategoryName } from "#lib/util/category_util.ts";
    import { mapStyleLabel } from "#lib/util/map_i18n.ts";
    import { getIconForLocation } from "#lib/util/icon_util.ts";
    import { searchLocations } from "#lib/stores/search_store.ts";
    import { baseMapStyles } from "#lib/vendor/maplibre-layer-manager/layers.ts";
    import { orderedCatalog, siteSearchFilters, plazaFilters, type CategoryRule } from "#lib/models/site_settings.ts";
    import { normalizeTrailSearchFilterSections } from "#lib/models/trail_search_settings.ts";
    import type { Category } from "#lib/models/category.ts";
    import type { PageData, PageProps } from "./$types";

    let { data }: PageProps = $props();
    function initial({ config, section, categories, subcategories }: PageData) {
        const children = orderedCatalog(subcategories, config.categories.subcategories);
        const groups = orderedCatalog(categories, config.categories.categories).map((item) => ({
            ...item,
            children: children.filter((child) => child.category === item.id),
        }));
        return {
            section,
            revision: config.revision,
            groups,
            search: normalizeTrailSearchFilterSections(config.search),
            map: $state.snapshot(config.map),
            location: $state.snapshot(config.map.location) ?? { name: "", lat: undefined, lon: undefined },
            key: "",
            clearKey: false,
        };
    }
    let draft = $state(untrack(() => initial(data)));
    let ready = $state(false);
    onMount(() => {
        ready = true;
    });
    let saving = $state(false);
    let message = $state("");
    let places = $state<SearchItem[]>([]);
    let placeQuery = $state("");
    const styles = $derived([...Object.keys(baseMapStyles), ...draft.map.tilesets.map((item) => item.name).filter(Boolean)]);
    const title = $derived(`site-${data.section}`);
    $effect(() => {
        if (data.section !== draft.section) {
            draft = initial(data);
            message = "";
            places = [];
            placeQuery = "";
        }
    });
    async function lookup(q: string) {
        try {
            const hits = await searchLocations(q, 5);
            if (placeQuery === q)
                places = hits.map((value) => ({
                    text: value.name,
                    description: value.description,
                    icon: getIconForLocation(value),
                    value,
                }));
        } catch {
            if (placeQuery === q) places = [];
        }
    }
    function choosePlace({ value }: SearchItem) {
        draft.location = { name: value.name, lat: value.lat, lon: value.lon };
        message = "";
    }
    function move(list: CategoryRule[], index: number, offset: number) {
        const [item] = list.splice(index, 1);
        list.splice(index + offset, 0, item);
        message = "";
    }
    function payload() {
        const { revision, section, groups, map, location, search, key, clearKey } = draft;
        const rule = ({ id, visible }: CategoryRule) => ({ id, visible });
        if (section === "categories")
            return {
                revision,
                categories: {
                    categories: groups.map(rule),
                    subcategories: groups.flatMap((group) => group.children.map(rule)),
                },
            };
        if (section === "search")
            return {
                revision,
                search: Object.fromEntries(siteSearchFilters.map((filter) => [filter.id, search[filter.id]])),
            };
        return {
            revision,
            map: {
                ...map,
                mapClusteringMaxZoom: Number(map.mapClusteringMaxZoom),
                location:
                    map.mapFocus === "location"
                        ? { name: location.name.trim(), lat: Number(location.lat), lon: Number(location.lon) }
                        : undefined,
            },
            tiandituKey: clearKey ? "" : key.trim() || undefined,
        };
    }
    async function save(e: SubmitEvent) {
        e.preventDefault();
        if (!ready || saving) return;
        if (
            draft.section === "map" &&
            ["Tianditu", "Tianditu Satellite"].includes(draft.map.base) &&
            !data.hasDeploymentKey &&
            (draft.clearKey || (!draft.key.trim() && !data.config.hasTiandituKey))
        ) {
            message = "site-key-unset";
            return;
        }
        const section = draft.section;
        saving = true;
        message = "";
        try {
            const response = await fetch(`/api/v1/admin/settings/${section}`, {
                method: "PUT",
                headers: { "content-type": "application/json" },
                body: JSON.stringify(payload()),
            });
            if (!response.ok) {
                if (section === draft.section)
                    message =
                        response.status === 409
                            ? "site-conflict"
                            : response.status === 400
                              ? "site-invalid"
                              : "site-save-error";
                return;
            }
            if (section === draft.section) {
                draft.key = "";
                draft.clearKey = false;
                draft.revision = (await response.json()).revision;
                message = "settings-saved";
            }
            await refreshAll();
        } catch {
            if (section === draft.section && !message) message = "site-save-error";
        } finally {
            saving = false;
        }
    }
</script>

<svelte:head><title>{$_(title)} · VoyageTrack</title></svelte:head>

{#snippet catalogRow(item: Category & CategoryRule, list: CategoryRule[], index: number, child = false)}
    {@const name = displayCategoryName(item, $locale, $_)}
    <div class="flex min-w-0 flex-1 items-center gap-2">
        <Checkbox id={`visible-${item.id}`} bind:checked={item.visible} onCheckedChange={() => (message = "")} />
        <Label
            for={`visible-${item.id}`}
            class={child ? "flex-1 leading-5 text-muted-foreground" : "flex-1 font-semibold leading-5"}
        >
            {name}
        </Label>
        <Button
            variant="ghost"
            size="icon"
            aria-label={`${$_("move-up")} ${name}`}
            disabled={index === 0}
            onclick={() => move(list, index, -1)}
        >
            <ArrowUp />
        </Button>
        <Button
            variant="ghost"
            size="icon"
            aria-label={`${$_("move-down")} ${name}`}
            disabled={index === list.length - 1}
            onclick={() => move(list, index, 1)}
        >
            <ArrowDown />
        </Button>
    </div>
{/snippet}

<form class="max-w-4xl space-y-5" onsubmit={save} oninput={() => (message = "")}>
    <header class="sticky top-16 z-10 flex flex-wrap items-center justify-between gap-3 bg-workspace py-2 sm:static sm:py-0">
        <h1 class="text-3xl font-semibold tracking-tight">{$_(title)}</h1>
        <div class="flex items-center gap-3">
            {#if message === "settings-saved"}<span
                    role="status"
                    class="flex items-center gap-1 text-sm text-muted-foreground"
                >
                    <Check class="size-4" />{$_(message)}
                </span>{/if}
            <Button size="lg" type="submit" disabled={!ready || saving}>
                {$_(saving ? "operations-saving" : "site-save")}
            </Button>
        </div>
    </header>
    {#if message && message !== "settings-saved"}
        <Alert variant="destructive">
            {$_(message)}
            {#if message === "site-conflict"}<Button variant="link" onclick={() => window.location.reload()}>
                    {$_("operations-discard-reload")}
                </Button>{/if}
        </Alert>
    {/if}
    <fieldset disabled={!ready || saving} class="min-w-0 space-y-5">
        {#if draft.section === "map"}
            <Card.Root class="overflow-visible">
                <Card.Header>
                    <Card.Title>{$_("site-map-view")}</Card.Title><Card.Description>
                        {$_("site-map-description")}
                    </Card.Description>
                </Card.Header>
                <Card.Content class="grid gap-5 sm:grid-cols-2">
                    <div class="space-y-2">
                        <Label for="map-style">{$_("site-map-style")}</Label>
                        <NativeSelect.Root id="map-style" class="w-full" bind:value={draft.map.base}>
                            {#each styles as style}<NativeSelect.Option value={style}>
                                    {mapStyleLabel(style, $_)}
                                </NativeSelect.Option>{/each}
                        </NativeSelect.Root>
                    </div>
                    <div class="space-y-2">
                        <Label for="map-focus">{$_("site-focus")}</Label>
                        <NativeSelect.Root id="map-focus" class="w-full" bind:value={draft.map.mapFocus}>
                            <NativeSelect.Option value="trails">{$_("site-fit-trails")}</NativeSelect.Option>
                            <NativeSelect.Option value="location">{$_("site-fixed-location")}</NativeSelect.Option>
                        </NativeSelect.Root>
                    </div>
                    {#if draft.map.mapFocus === "location"}
                        <div class="space-y-3 sm:col-span-2">
                            <Search
                                label={$_("search-places")}
                                items={places}
                                bind:value={placeQuery}
                                onupdate={lookup}
                                onclick={choosePlace}
                            />
                            <div class="grid grid-cols-2 gap-3 sm:grid-cols-3">
                                <div class="col-span-2 space-y-2 sm:col-span-1">
                                    <Label for="place">{$_("location")}</Label><Input
                                        id="place"
                                        required
                                        maxlength={120}
                                        bind:value={draft.location.name}
                                    />
                                </div>
                                <div class="space-y-2">
                                    <Label for="lat">{$_("latitude")}</Label><Input
                                        id="lat"
                                        type="number"
                                        min={-90}
                                        max={90}
                                        step="any"
                                        required
                                        bind:value={draft.location.lat}
                                    />
                                </div>
                                <div class="space-y-2">
                                    <Label for="lon">{$_("longitude")}</Label><Input
                                        id="lon"
                                        type="number"
                                        min={-180}
                                        max={180}
                                        step="any"
                                        required
                                        bind:value={draft.location.lon}
                                    />
                                </div>
                            </div>
                        </div>
                    {/if}
                    <div class="space-y-2">
                        <Label for="zoom">{$_("map-trail-preview-zoom-level")}</Label><Input
                            id="zoom"
                            type="number"
                            min={0}
                            max={22}
                            step={1}
                            required
                            bind:value={draft.map.mapClusteringMaxZoom}
                        />
                    </div>
                    <div class="flex items-center gap-2 sm:mt-5">
                        <Checkbox
                            id="start-marker"
                            bind:checked={draft.map.showTrailStartMarker}
                            onCheckedChange={() => (message = "")}
                        /><Label for="start-marker">{$_("show-trail-start-marker")}</Label>
                    </div>
                </Card.Content>
            </Card.Root>
            <Card.Root>
                <Card.Header>
                    <Card.Title>{$_("tianditu")}</Card.Title><Card.Description>
                        {$_(
                            data.config.hasTiandituKey
                                ? "site-key-set"
                                : data.hasDeploymentKey
                                  ? "site-key-env"
                                  : "site-key-unset"
                        )}
                    </Card.Description>
                </Card.Header>
                <Card.Content class="space-y-3">
                    <Label for="map-key">{$_("tianditu-api-key")}</Label>
                    <Input
                        id="map-key"
                        type="password"
                        autocomplete="new-password"
                        maxlength={256}
                        placeholder={$_("tianditu-api-key-placeholder")}
                        disabled={draft.clearKey}
                        bind:value={draft.key}
                    />
                    {#if data.config.hasTiandituKey}<div class="flex items-center gap-2">
                            <Checkbox
                                id="clear-key"
                                bind:checked={draft.clearKey}
                                onCheckedChange={() => (message = "")}
                            /><Label for="clear-key">{$_("site-key-clear")}</Label>
                        </div>{/if}
                </Card.Content>
            </Card.Root>
            <Card.Root>
                <Card.Header>
                    <Card.Title>{$_("tilesets")}</Card.Title><Card.Description>{$_("site-url-hint")}</Card.Description>
                </Card.Header>
                <Card.Content class="space-y-4">
                    {#each draft.map.tilesets as item, i}
                        <div class="grid grid-cols-[1fr_auto] items-end gap-3 sm:grid-cols-[1fr_2fr_auto]">
                            <div class="col-span-2 space-y-2 sm:col-span-1">
                                <Label for={`layer-${i}`}>{$_("name")}</Label><Input
                                    id={`layer-${i}`}
                                    maxlength={60}
                                    required
                                    value={item.name}
                                    oninput={(event) => {
                                        const selected = draft.map.base === item.name;
                                        item.name = event.currentTarget.value;
                                        if (selected) draft.map.base = item.name || "OpenFreeMap";
                                    }}
                                />
                            </div>
                            <div class="space-y-2">
                                <Label for={`url-${i}`}>{$_("url")}</Label><Input
                                    id={`url-${i}`}
                                    type="url"
                                    pattern="https://.+"
                                    placeholder="https://…/style.json"
                                    required
                                    bind:value={item.url}
                                />
                            </div>
                            <Button
                                variant="outline"
                                size="icon"
                                aria-label={$_("delete-tileset")}
                                onclick={() => {
                                    if (draft.map.base === item.name) draft.map.base = "OpenFreeMap";
                                    draft.map.tilesets.splice(i, 1);
                                    message = "";
                                }}
                            >
                                <Trash />
                            </Button>
                        </div>
                    {/each}
                    <Button
                        variant="outline"
                        disabled={draft.map.tilesets.length >= 24}
                        onclick={() => {
                            draft.map.tilesets.push({ name: "", url: "" });
                            message = "";
                        }}
                    >
                        <Plus />{$_("add-tileset")}
                    </Button>
                    <div class="grid gap-4 border-t border-border pt-4 sm:grid-cols-2">
                        {#each ["terrain", "hillshading"] as field}
                            {@const key = field as "terrain" | "hillshading"}
                            <div class="space-y-2">
                                <Label for={key}>{$_(`${key}-url`)}</Label><Input
                                    id={key}
                                    type="url"
                                    pattern="https://.+"
                                    placeholder="https://…/tiles.json"
                                    bind:value={draft.map.terrain[key]}
                                />
                            </div>
                        {/each}
                    </div>
                </Card.Content>
            </Card.Root>
        {:else if draft.section === "search"}
            <Card.Root>
                <Card.Header>
                    <Card.Title>{$_("settings-search-placement")}</Card.Title><Card.Description>
                        {$_("site-search-description")}
                    </Card.Description>
                </Card.Header>
                <Card.Content class="divide-y divide-border">
                    {#each siteSearchFilters as filter (filter.id)}
                        <div class="flex items-center justify-between gap-3 py-3">
                            <div class="space-y-1">
                                <Label for={`filter-${filter.id}`}>{$_(filter.label)}</Label>
                                <p class="text-xs text-muted-foreground">
                                    {$_(
                                        Object.values(plazaFilters).some((key) => key === filter.id)
                                            ? "site-plaza-map"
                                            : "map"
                                    )}
                                </p>
                            </div>
                            <NativeSelect.Root id={`filter-${filter.id}`} class="w-32" bind:value={draft.search[filter.id]}>
                                <NativeSelect.Option value="general">{$_("site-general")}</NativeSelect.Option>
                                <NativeSelect.Option value="advanced">{$_("trail-search-more")}</NativeSelect.Option>
                            </NativeSelect.Root>
                        </div>
                    {/each}
                </Card.Content>
            </Card.Root>
        {:else}
            <Card.Root>
                <Card.Header>
                    <Card.Title>{$_("site-order")}</Card.Title><Card.Description>
                        {$_("site-categories-description")}
                    </Card.Description>
                </Card.Header>
                <Card.Content class="divide-y divide-border">
                    {#each draft.groups as group, i (group.id)}
                        <Collapsible.Root class="py-2">
                            <div class="flex items-center gap-2">
                                {@render catalogRow(group, draft.groups, i)}
                                {#if group.children.length}
                                    <Collapsible.Trigger
                                        class="flex size-8 items-center justify-center rounded-lg hover:bg-muted data-[state=open]:rotate-180"
                                        aria-label={`${displayCategoryName(group, $locale, $_)} · ${$_("subcategory")}`}
                                    >
                                        <ChevronDown class="size-4" />
                                    </Collapsible.Trigger>
                                {:else}<span class="size-8"></span>{/if}
                            </div>
                            <Collapsible.Content
                                class="ml-3 mt-2 space-y-1 border-l border-border pl-3 pr-10 sm:ml-5 sm:pl-5"
                            >
                                {#each group.children as child, j (child.id)}{@render catalogRow(
                                        child,
                                        group.children,
                                        j,
                                        true
                                    )}{/each}
                            </Collapsible.Content>
                        </Collapsible.Root>
                    {/each}
                </Card.Content>
            </Card.Root>
        {/if}
    </fieldset>
</form>
