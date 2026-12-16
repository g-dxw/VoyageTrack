<script lang="ts">
    import ArrowLeft from "@lucide/svelte/icons/arrow-left";
    import Eye from "@lucide/svelte/icons/eye";
    import Save from "@lucide/svelte/icons/save";
    import Send from "@lucide/svelte/icons/send";
    import Route from "@lucide/svelte/icons/route";
    import MapPin from "@lucide/svelte/icons/map-pin";
    import FileText from "@lucide/svelte/icons/file-text";
    import Notebook from "@lucide/svelte/icons/notebook-pen";
    import Mountain from "@lucide/svelte/icons/mountain-snow";
    import Clock from "@lucide/svelte/icons/clock-3";
    import X from "@lucide/svelte/icons/x";
    import Lock from "@lucide/svelte/icons/lock-keyhole";
    import { Button, buttonVariants } from "#lib/components/ui/button/index.ts";
    import { Label } from "#lib/components/ui/label/index.ts";
    import { Alert } from "#lib/components/ui/alert/index.ts";
    import { Switch } from "#lib/components/ui/switch/index.ts";
    import GPX from "#lib/models/gpx/gpx.ts";
    import { formatDistance, formatElevation, formatTimeHHMM } from "#lib/util/format_util.ts";
    import { extractDevicePhotoExif } from "#lib/util/exif_util.ts";
    import { RouteStage } from "./route_stage.svelte";
    import {
        trackLines,
        measure,
        located,
        metres,
        nearest,
        routeFile,
        waypointRows,
        type Location,
        type WaypointBlock,
    } from "./route_geometry";
    import BasicPanel from "./basic_panel.svelte";
    import WaypointPanel from "./waypoint_panel.svelte";
    import ArticlePanel from "./article_panel.svelte";
    import RouteCanvas from "./route_canvas.svelte";
    import RouteTools from "./route_tools.svelte";
    import ReadonlyMap from "#lib/components/publishing/readonly_map.svelte";
    import { articlePoints } from "#lib/components/publishing/map_preview.ts";
    import { beforeNavigate, goto } from "$app/navigation";
    import { onMount, tick, untrack } from "svelte";
    import { _ } from "svelte-i18n";
    import ArticleRenderer from "#lib/components/publishing/article_renderer.svelte";
    import TrackPreview from "#lib/components/publishing/track_preview.svelte";
    import type { ArticleDocument, Asset, ContentBlock, Draft } from "#lib/models/operations.ts";
    import {
        draftTrackURL,
        operationsErrorKey,
        readDraft,
        saveDraft,
        submitDraft,
        uploadAsset,
        uploadTrack,
    } from "#lib/util/operations_api.ts";
    import { sanitizeHTML } from "#lib/util/sanitize_html.ts";
    import { copyDocument, mediaBlock, mediaFileIsSupported, newContentBlock, serializedEditor } from "./editor_state";
    import MediaLibrary from "./media_library.svelte";
    import StatusBadge from "./status_badge.svelte";

    let { initialDraft, backHref = "/operations" }: { initialDraft: Draft; backHref?: string } = $props();
    let current = $state<Draft>(untrack(() => initialDraft));
    let name = $state(untrack(() => initialDraft.name));
    let content = $state<ArticleDocument>(untrack(() => copyDocument(initialDraft.document)));
    let baseline = $state(untrack(() => serializedEditor(initialDraft.name, initialDraft.document)));
    let busy = $state(false);
    let mediaBusy = $state(false);
    let showMedia = $state(false);
    let mediaSection = $state<HTMLElement>();
    let showPreview = $state(false);
    let errorKey = $state("");
    let noticeKey = $state("");
    const conflict = $derived(errorKey === "operations-error-conflict");
    let pendingNavigation = $state("");
    let allowNavigation = false;
    type Tab = "basic" | "points" | "article";
    const tabs = [
        { id: "basic", icon: FileText },
        { id: "points", icon: MapPin },
        { id: "article", icon: Notebook },
    ] as const;
    let tab = $state<Tab>(untrack(() => (initialDraft.track ? "points" : "basic")));
    let selectedId = $state("");
    let picking = $state<"new" | "move" | null>(null);
    let snap = $state(true);
    let gpx = $state.raw<GPX | null>(null);
    let routeChanged = $state(false);
    let stage = $state<RouteStage>();
    let canvas = $state<RouteCanvas>();
    let mapFrame = $state<HTMLDivElement>();
    let trackFailure = $state(false);
    let retry = $state(0);

    let expanded = $state(false);
    const route = $derived(measure(gpx ? trackLines(gpx) : []));
    const rows = $derived(waypointRows(content.blocks, route));
    const source = $derived(current.track ? draftTrackURL(current) : "");
    const filename = $derived(current.track?.filename);
    const dirty = $derived(!!stage?.changed || routeChanged || serializedEditor(name, content) !== baseline);
    const locked = $derived(current.status === "pending");
    const disabled = $derived(locked || busy || mediaBusy);
    const canEdit = $derived(!disabled && !stage);
    const loadingTrack = $derived(!!current.track && !gpx && !trackFailure);
    const metrics = $derived((stage?.valid ? stage.gpx : routeChanged ? gpx : null)?.features);
    const seconds = $derived(metrics ? metrics.duration / 1000 : current.track?.duration);

    $effect(() => {
        void retry;
        void filename;
        const url = source;
        const controller = new AbortController();
        trackFailure = false;
        gpx = null;
        if (!url) return;
        const timeout = setTimeout(() => {
            trackFailure = true;
            controller.abort();
        }, 15000);
        void (async () => {
            try {
                const response = await fetch(url, { cache: "no-store", signal: controller.signal });
                if (!response.ok) throw new Error("track");
                const parsed = GPX.parse(await response.text());
                parsed.convertRoutesToTracks();
                if (!trackLines(parsed).some((line) => line.length > 1)) throw new Error("geometry");
                if (!controller.signal.aborted) gpx = parsed;
            } catch {
                if (!controller.signal.aborted) trackFailure = true;
            } finally {
                clearTimeout(timeout);
            }
        })();
        return () => {
            controller.abort();
            clearTimeout(timeout);
        };
    });

    $effect(() => {
        if (!noticeKey || noticeKey === "operations-media-inserted-unsaved") return;
        const timer = setTimeout(() => (noticeKey = ""), 4500);
        return () => clearTimeout(timer);
    });

    onMount(() => {
        const protect = (event: BeforeUnloadEvent) => {
            if (dirty || busy || mediaBusy) {
                event.preventDefault();
                event.returnValue = "";
            }
        };
        window.addEventListener("beforeunload", protect);
        return () => window.removeEventListener("beforeunload", protect);
    });

    beforeNavigate((navigation) => {
        if (busy || mediaBusy) {
            navigation.cancel();
            noticeKey = "operations-operation-running";
            return;
        }
        if (!dirty || allowNavigation) return;
        if (
            navigation.to &&
            navigation.from &&
            navigation.to.url.pathname === navigation.from.url.pathname &&
            navigation.to.url.search === navigation.from.url.search
        )
            return;
        navigation.cancel();
        if (navigation.to)
            pendingNavigation = navigation.to.url.pathname + navigation.to.url.search + navigation.to.url.hash;
    });

    function acceptServer(next: Draft, replace = false) {
        current = next;
        baseline = serializedEditor(next.name, next.document);
        if (replace) {
            routeChanged = false;
            stage = undefined;
            picking = null;
            if (selectedId && !next.document.blocks.some((block) => block.id === selectedId)) selectedId = "";
            name = next.name;
            content = copyDocument(next.document);
            errorKey = "";
            noticeKey = "";
        }
    }

    async function saveChanges(): Promise<Draft | null> {
        if (disabled || stage) return null;
        if (!name.trim()) {
            showPreview = false;
            changeTab("basic");
            errorKey = "operations-name-required";
            return null;
        }
        if (!dirty) return current;
        busy = true;
        errorKey = "";
        noticeKey = "";
        try {
            const file = routeChanged && gpx ? routeFile(gpx) : undefined;
            if (file && file.size > 20 * 1024 * 1024) {
                errorKey = "operations-track-size-error";
                return null;
            }
            const next = await saveDraft(
                current,
                {
                    revision: current.revision,
                    name: name.trim(),
                    document: copyDocument(content),
                },
                undefined,
                file
            );
            acceptServer(next, true);
            noticeKey = "operations-draft-saved";
            return next;
        } catch (cause) {
            errorKey = operationsErrorKey(cause);
            return null;
        } finally {
            busy = false;
        }
    }

    async function submit() {
        if (disabled) return;
        if (!content.summary.trim()) {
            showPreview = false;
            changeTab("basic");
            errorKey = "operations-summary-required";
            return;
        }
        if (!current.track && !routeChanged) {
            errorKey = "operations-track-required";
            return;
        }
        const saved = await saveChanges();
        if (!saved) return;
        busy = true;
        errorKey = "";
        noticeKey = "";
        try {
            const next = await submitDraft(saved, saved.revision);
            acceptServer(next, true);
            noticeKey = "operations-submitted";
        } catch (cause) {
            errorKey = operationsErrorKey(cause);
        } finally {
            busy = false;
        }
    }

    async function reloadServer() {
        if (busy || mediaBusy) return;
        busy = true;
        errorKey = "";
        noticeKey = "";
        try {
            acceptServer(await readDraft(current), true);
            retry++;
            noticeKey = "operations-reloaded";
        } catch (cause) {
            errorKey = operationsErrorKey(cause);
        } finally {
            busy = false;
        }
    }

    async function replaceTrack(event: Event) {
        const input = event.currentTarget as HTMLInputElement;
        const file = input.files?.[0];
        input.value = "";
        if (!file || disabled) return;
        if (file.size > 20 * 1024 * 1024) {
            errorKey = "operations-track-size-error";
            return;
        }
        const saved = await saveChanges();
        if (!saved) return;
        busy = true;
        errorKey = "";
        noticeKey = "";
        try {
            acceptServer(await uploadTrack(saved.id, saved.revision, file), true);
            noticeKey = "operations-track-uploaded";
        } catch (cause) {
            errorKey = operationsErrorKey(cause);
        } finally {
            busy = false;
        }
    }

    function insertMedia(assets: Asset[], index: number) {
        if (disabled || !assets.length || content.blocks.length >= 100) return;
        content.blocks.splice(index, 0, mediaBlock(crypto.randomUUID(), assets, $_("operations-block-media")));
        showMedia = false;
        changeTab("article");
        void tick().then(() =>
            document.getElementById(`block-${content.blocks[index]?.id}`)?.scrollIntoView({ block: "center" })
        );
        noticeKey = "operations-media-inserted-unsaved";
    }

    async function openInlineMedia() {
        showMedia = true;
        await tick();
        mediaSection?.focus();
        mediaSection?.scrollIntoView({ block: "start" });
    }

    async function openMediaPage() {
        const saved = dirty ? await saveChanges() : current;
        if (saved) await goto(`/operations/${saved.id}/media`);
    }

    async function discardAndLeave() {
        const target = pendingNavigation;
        if (!target) return;
        allowNavigation = true;
        pendingNavigation = "";
        try {
            await goto(target);
        } finally {
            allowNavigation = false;
        }
    }
    function changeTab(next: Tab) {
        tab = next;
        picking = null;
        if (next !== "points") selectedId = "";
        expanded = !!selectedId;
    }
    function selectPoint(id: string, focus = true) {
        changeTab("points");
        selectedId = id;
        expanded = !!id;
        const p = content.blocks.find((block) => block.id === id)?.point;
        if (focus && p) canvas?.focusPoint(p);
    }
    function beginPick(move: boolean) {
        if (!canEdit) return;
        if (picking) {
            picking = null;
            return;
        }
        if (!move) selectPoint("");
        expanded = false;
        if (trackFailure && !move) {
            const block = addPoint();
            if (block) selectPoint(block.id);
            return;
        }
        picking = move ? "move" : "new";
        void tick().then(() => mapFrame?.scrollIntoView({ block: "nearest" }));
    }
    function position(location: Location, useSnap: boolean, time?: Date) {
        const hit = nearest(route, location, time ? { time } : undefined);
        const coord = hit && useSnap ? hit : location;
        return {
            lon: +coord.lon.toFixed(7),
            lat: +coord.lat.toFixed(7),
            distance: hit ? +hit.distance.toFixed(2) : undefined,
        };
    }
    function addPoint(location?: Location, photo?: { name: string; time?: Date }) {
        if (content.blocks.length >= 100) {
            errorKey = "operations-block-limit";
            return;
        }
        const block = newContentBlock(crypto.randomUUID(), "waypoint", photo?.name) as WaypointBlock;
        block.point.name = photo?.name || "";
        if (location) Object.assign(block.point, position(location, !photo && snap, photo?.time));
        if (photo) block.point.icon = "camera";
        const next = rows.find((row) => (row.distance ?? Infinity) > (block.point.distance ?? Infinity));
        const index = next ? content.blocks.findIndex((item) => item.id === next.block.id) : content.blocks.length;
        content.blocks.splice(index, 0, block);
        return content.blocks[index] as WaypointBlock;
    }
    function movePoint(id: string, location: Location) {
        if (!canEdit) return;
        const block = content.blocks.find((block) => block.id === id);
        if (block?.point) Object.assign(block.point, position(location, snap));
        selectPoint(id, false);
    }
    function pick(location: Location) {
        if (!canEdit || loadingTrack) return;
        if (picking === "move" && selectedId) return movePoint(selectedId, location);
        const block = addPoint(location);
        if (block) selectPoint(block.id, false);
        picking = null;
    }
    function removePoint(id: string) {
        if (!canEdit) return;
        content.blocks = content.blocks.filter((block) => block.id !== id);
        selectPoint("");
    }
    function mergePoint(source: WaypointBlock, target: WaypointBlock) {
        if (!canEdit) return;
        const ids = [...new Set([...(target.assetIds ?? []), ...(source.assetIds ?? [])])];
        if (ids.length > 99) {
            errorKey = "composer-too-many";
            return;
        }
        target.assetIds = ids;
        const caption = document.createElement("p");
        caption.textContent = source.point.name;
        target.point.description = sanitizeHTML(
            [target.point.description, source.point.name ? caption.outerHTML : "", source.point.description].join("")
        );
        removePoint(source.id);
        selectPoint(target.id);
    }
    async function uploadPhotos(files: File[], target?: ContentBlock) {
        if (!canEdit || !files.length) return;
        if (files.some((file) => !mediaFileIsSupported(file))) {
            errorKey = "operations-media-type-error";
            return;
        }
        if (files.some((file) => file.size > 20 * 1024 * 1024)) {
            errorKey = "operations-media-size-error";
            return;
        }
        mediaBusy = true;
        errorKey = "";
        noticeKey = "";
        let skipped = 0,
            lastId = "";
        try {
            for (const file of files) {
                let block = target;
                const coords = !target ? (await extractDevicePhotoExif(file)).coordinates : undefined;
                if (!target) {
                    if (!coords || !located(coords)) {
                        skipped++;
                        continue;
                    }
                    const projected = position(coords, false, coords.time);
                    block = rows.find(
                        ({ block, distance }) =>
                            located(block.point) &&
                            metres(block.point, coords) < 30 &&
                            (distance == null || projected.distance == null || Math.abs(distance - projected.distance) < 80)
                    )?.block;
                    if (!block && content.blocks.length >= 100) {
                        errorKey = "operations-block-limit";
                        break;
                    }
                }
                if ((block?.assetIds?.length ?? 0) >= 99) {
                    errorKey = "composer-too-many";
                    break;
                }
                const title = file.name.replace(/\.[^.]+$/, "").slice(0, 255);
                const next = await uploadAsset(
                    current,
                    current.revision,
                    file,
                    target?.type === "media" ? "photo" : "waypoint",
                    title,
                    ""
                );
                const added = next.assets.find((asset) => !current.assets.some((old) => old.id === asset.id));
                acceptServer(next);
                if (!added) throw new Error("asset_missing");
                if (!block && coords) block = addPoint(coords, { name: title, time: coords.time });
                if (block) {
                    block.assetIds = [...(block.assetIds ?? []), added.id];
                    lastId = block.id;
                }
            }
            if (!errorKey) noticeKey = skipped ? "composer-gps-skipped" : "composer-photo-added";
            if (lastId && !target) selectPoint(lastId);
        } catch (cause) {
            errorKey = operationsErrorKey(cause);
        } finally {
            mediaBusy = false;
        }
    }
    function startRoute() {
        if (!canEdit || loadingTrack || trackFailure) return;
        picking = null;
        expanded = false;
        stage = new RouteStage(gpx);
    }
    function applyRoute() {
        if (!stage?.valid || disabled) return;
        if (stage.changed) {
            for (const block of content.blocks) {
                if (block.point && located(block.point)) {
                    const hit = nearest(stage.route, block.point);
                    if (hit) block.point.distance = +hit.distance.toFixed(2);
                }
            }
            gpx = stage.gpx;
            routeChanged = true;
            noticeKey = "composer-route-applied";
        }
        stage = undefined;
    }
    let touchStart = 0;
    function shortcut(event: KeyboardEvent) {
        if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "s") {
            event.preventDefault();
            if (canEdit && dirty) void saveChanges();
        }
    }
</script>

<svelte:window onkeydown={shortcut} />
<div class="composer min-w-0 space-y-3" data-testid="operations-editor">
    <header class="flex flex-wrap items-center justify-between gap-3">
        <div class="flex min-w-0 flex-1 items-center gap-3">
            <Button
                href={backHref}
                variant="outline"
                size="icon-lg"
                aria-label={$_(backHref === "/operations" ? "composer-back" : "operations-back-to-trails")}
                title={$_(backHref === "/operations" ? "composer-back" : "operations-back-to-trails")}
            >
                <ArrowLeft />
            </Button>
            <div class="min-w-0">
                <div class="flex min-w-0 items-center gap-2">
                    <h1 class="min-w-0 truncate text-xl font-semibold sm:text-2xl" title={name}>
                        {name || $_("composer-edit")}
                    </h1>
                    <StatusBadge status={current.status} />
                </div>
                <p class="mt-0.5 truncate text-xs text-muted-foreground" role="status">
                    {#if current.personal}<Lock class="mr-1 inline size-3" />{$_("personal-track-source")} ·
                    {/if}
                    {#if mediaBusy}{$_("operations-uploading")}{:else if dirty}{$_("operations-unsaved-changes")}{:else}{$_(
                            "operations-saved-version",
                            { values: { version: current.revision } }
                        )}{/if}
                </p>
            </div>
        </div>
        <div class="flex w-full flex-wrap items-center gap-2 sm:w-auto">
            <Button
                variant="outline"
                class="h-9 grow"
                disabled={busy || mediaBusy || !!stage}
                onclick={() => {
                    picking = null;
                    showPreview = !showPreview;
                }}
            >
                <Eye />{$_(showPreview ? "operations-return-editor" : "operations-preview")}
            </Button>
            {#if !locked}
                <Button variant="outline" class="h-9 grow" disabled={!canEdit || !dirty} onclick={saveChanges}>
                    <Save />{$_(busy ? "operations-saving" : "operations-save-draft")}
                </Button>
                <Button
                    class="h-9 grow"
                    disabled={!canEdit || (!!current.personal && current.status === "published" && !dirty)}
                    onclick={submit}
                >
                    <Send />{$_("operations-submit-review")}
                </Button>
            {/if}
        </div>
    </header>
    {#if pendingNavigation}<Alert class="gap-3">
            <p>{$_("operations-leave-unsaved")}</p>
            <div class="flex flex-wrap gap-2">
                <Button variant="outline" onclick={() => (pendingNavigation = "")}>
                    {$_("operations-keep-editing")}
                </Button><Button variant="outline" onclick={discardAndLeave}>{$_("operations-discard-leave")}</Button>
            </div>
        </Alert>{/if}
    {#if errorKey}<Alert variant="destructive" class="justify-items-start gap-3">
            <p>{$_(errorKey)}</p>
            {#if conflict}<p class="text-sm">{$_("operations-conflict-preserved")}</p>
                <Button type="button" variant="outline" disabled={busy} onclick={reloadServer}>
                    {$_("operations-discard-reload")}
                </Button>{/if}
        </Alert>{/if}
    {#if noticeKey}<p role="status" class="rounded-lg bg-accent px-3 py-2 text-sm text-accent-foreground">
            {$_(noticeKey)}
        </p>{/if}
    {#if current.reason}<div class="rounded-xl border border-border bg-card p-4">
            <h2 class="font-semibold">{$_("operations-review-reason")}</h2>
            <p class="mt-2 whitespace-pre-wrap wrap-anywhere">{current.reason}</p>
        </div>{/if}
    {#if locked}<Alert role="note">{$_("operations-pending-readonly")}</Alert>{:else if current.status === "published"}<Alert
            role="note"
        >
            {$_("operations-published-edit-help")}
        </Alert>{/if}

    {#if showPreview}
        <section
            class="space-y-5 rounded-xl border border-border bg-card p-4 sm:p-6"
            aria-label={$_("operations-article-preview")}
        >
            {#if gpx}
                <div class="h-[45vh] min-h-72 overflow-hidden rounded-xl border border-border">
                    <ReadonlyMap {gpx} waypoints={articlePoints(content).waypoints} showTerrain showSandboxControl />
                </div>
            {:else if current.track}
                <TrackPreview
                    document={content}
                    {source}
                    title={$_("operations-map-preview")}
                    description={$_("operations-map-preview-help")}
                    downloadLabel={$_("operations-download-track")}
                />
            {/if}
            {#if current.track && !routeChanged}<a href={source} download class="text-sm text-accent-foreground underline">
                    {$_("operations-download-track")}
                </a>{/if}
            <ArticleRenderer
                document={content}
                assets={current.assets}
                {name}
                track={routeChanged && metrics && gpx
                    ? {
                          filename: "route.gpx",
                          date: current.track?.date ?? "",
                          distance: route.length,
                          duration: metrics.duration / 1000,
                          elevation_gain: metrics.elevationGain ?? 0,
                          elevation_loss: metrics.elevationLoss ?? 0,
                          lat: gpx.flatten()[0].$.lat!,
                          lon: gpx.flatten()[0].$.lon!,
                      }
                    : current.track}
            />
        </section>
    {:else}
        <div class="workbench overflow-hidden rounded-xl border border-border bg-card shadow-xs" class:expanded>
            <aside class="panel flex min-h-0 min-w-0 flex-col bg-card">
                <button
                    type="button"
                    class="grip shrink-0 touch-none cursor-row-resize"
                    aria-label={$_("composer-resize")}
                    aria-expanded={expanded}
                    onpointerdown={(e) => {
                        touchStart = e.clientY;
                        e.currentTarget.setPointerCapture(e.pointerId);
                    }}
                    onpointerup={(e) => {
                        if (Math.abs(e.clientY - touchStart) > 24) expanded = e.clientY < touchStart;
                    }}
                    onclick={(e) => {
                        if (e.detail === 0 || Math.abs(e.clientY - touchStart) <= 24) expanded = !expanded;
                    }}
                >
                    <span></span>
                </button>
                {#if stage}
                    <div class="min-h-0 flex-1 overflow-y-auto p-4">
                        <RouteTools
                            {stage}
                            {disabled}
                            action={$_("composer-apply")}
                            onapply={applyRoute}
                            oncancel={() => (stage = undefined)}
                        />
                    </div>
                {:else}
                    <div
                        class="flex shrink-0 items-center gap-1 border-b border-border p-2"
                        role="group"
                        aria-label={$_("composer-edit")}
                    >
                        {#each tabs as item}
                            <Button
                                variant={tab === item.id ? "secondary" : "ghost"}
                                class="h-9 min-w-0 flex-1 px-1"
                                aria-pressed={tab === item.id}
                                onclick={() => changeTab(item.id)}
                            >
                                <item.icon />{$_(`composer-${item.id}`)}
                            </Button>
                        {/each}
                    </div>
                    <div class="min-h-0 min-w-0 flex-1">
                        {#if tab === "basic"}
                            <BasicPanel
                                bind:name
                                bind:content
                                draft={current}
                                {disabled}
                                onmedia={openInlineMedia}
                                onlibrary={openMediaPage}
                            />
                        {:else if tab === "points"}
                            <WaypointPanel
                                bind:content
                                assets={current.assets}
                                {rows}
                                {selectedId}
                                {disabled}
                                {locked}
                                picking={!!picking}
                                onselect={selectPoint}
                                onpick={beginPick}
                                onphotos={uploadPhotos}
                                onremove={removePoint}
                                onmerge={mergePoint}
                            />
                        {:else}
                            <ArticlePanel
                                bind:content
                                assets={current.assets}
                                {disabled}
                                {locked}
                                onmedia={openInlineMedia}
                                onselect={selectPoint}
                                onphotos={uploadPhotos}
                            />
                        {/if}
                    </div>
                {/if}
            </aside>
            <div class="map-side flex min-h-0 min-w-0 flex-col" bind:this={mapFrame}>
                <div
                    class="map-bar flex min-w-0 flex-wrap items-center justify-between gap-2 border-b border-border px-3 py-2.5 text-sm"
                >
                    <div class="flex flex-wrap items-center gap-x-4 gap-y-1 tabular-nums">
                        {#if current.track || metrics}
                            <span class="flex items-center gap-1.5" title={$_("distance")}>
                                <Route class="size-4 text-primary" /><strong>
                                    {formatDistance(
                                        stage ? stage.route.length : routeChanged ? route.length : current.track?.distance
                                    )}
                                </strong>
                            </span>
                            <span class="flex items-center gap-1.5" title={$_("operations-ascent")}>
                                <Mountain class="size-4 text-muted-foreground" />{formatElevation(
                                    metrics ? metrics.elevationGain : current.track?.elevation_gain
                                )}
                            </span>
                            {#if seconds}<span
                                    class="duration flex items-center gap-1.5"
                                    title={$_("publishing-recorded-duration")}
                                >
                                    <Clock class="size-4 text-muted-foreground" />{formatTimeHHMM(seconds)}
                                </span>{/if}
                        {:else}<span class="text-muted-foreground">{$_("operations-no-track")}</span>{/if}
                    </div>
                    {#if !stage && !locked}
                        <div class="flex flex-wrap items-center gap-2">
                            {#if !current.personal}
                                <Label
                                    class={buttonVariants({
                                        variant: "ghost",
                                        size: "sm",
                                        class: "relative cursor-pointer focus-within:ring-2 focus-within:ring-ring",
                                    })}
                                >
                                    {$_(
                                        current.track || routeChanged
                                            ? "operations-replace-track"
                                            : "operations-upload-track"
                                    )}
                                    <input
                                        class="sr-only"
                                        type="file"
                                        accept=".gpx,.fit,.tcx,.kml,.kmz"
                                        {disabled}
                                        onchange={replaceTrack}
                                        aria-label={$_("operations-upload-track")}
                                    />
                                </Label>
                            {/if}
                            <Button
                                size="sm"
                                variant="outline"
                                disabled={disabled || loadingTrack || trackFailure}
                                onclick={startRoute}
                            >
                                {$_(gpx || current.track ? "edit-route" : "draw-a-route")}
                            </Button>
                        </div>
                    {/if}
                </div>
                <div class="relative min-h-0 flex-1">
                    {#if loadingTrack}<div
                            role="status"
                            class="grid h-full place-items-center text-sm text-muted-foreground"
                        >
                            {$_("publishing-preview-loading")}
                        </div>
                    {:else if trackFailure}<div
                            role="alert"
                            class="flex h-full flex-col items-center justify-center gap-3 px-4 text-center text-sm"
                        >
                            {$_("publishing-preview-failed")}<Button variant="outline" onclick={() => retry++}>
                                {$_("publishing-retry")}
                            </Button>
                        </div>
                    {:else}
                        <RouteCanvas
                            bind:this={canvas}
                            {gpx}
                            {route}
                            {stage}
                            {rows}
                            {selectedId}
                            {disabled}
                            picking={!!picking}
                            onselect={(id) => selectPoint(id, false)}
                            onmove={movePoint}
                            onpick={pick}
                            oncancel={() => (picking = null)}
                        />
                    {/if}
                </div>
                {#if !stage && !locked && gpx}
                    <div
                        class="map-footer flex flex-wrap items-center justify-between gap-2 border-t border-border px-3 py-2.5"
                    >
                        <Label class="shrink-0 cursor-pointer gap-2 text-xs">
                            <Switch {disabled} bind:checked={snap} aria-label={$_("composer-snap")} />{$_("composer-snap")}
                        </Label>
                        <span class="min-w-0 text-xs text-muted-foreground">
                            {$_(picking ? "composer-pick" : selectedId ? "composer-drag" : "composer-map-hint")}
                        </span>
                    </div>
                {/if}
            </div>
        </div>
        {#if showMedia}
            <section
                bind:this={mediaSection}
                tabindex="-1"
                class="scroll-mt-20 space-y-4 rounded-xl border border-border bg-card p-4 sm:p-6"
            >
                <div class="flex items-center justify-between gap-3">
                    <h2 class="text-lg font-semibold">{$_("operations-media-library")}</h2>
                    <Button variant="outline" disabled={mediaBusy} onclick={() => (showMedia = false)}>
                        <X />{$_("operations-close-media")}
                    </Button>
                </div>
                <MediaLibrary
                    draft={current}
                    referenceDocument={content}
                    readonly={locked || busy || !!stage}
                    onupdated={acceptServer}
                    onbusychange={(value) => (mediaBusy = value)}
                    oninsert={insertMedia}
                />
            </section>
        {/if}
    {/if}
    {#if !locked}<p class="text-xs leading-5 text-muted-foreground" role="note">
            {$_(current.personal ? "personal-track-publication-privacy" : "operations-submit-help")}
        </p>{/if}
</div>

<style>
    .composer {
        container-type: inline-size;
    }
    .workbench {
        display: grid;
        grid-template-columns: minmax(21rem, 30%) minmax(0, 1fr);
        grid-template-rows: minmax(0, 1fr);
        height: clamp(34rem, calc(100dvh - 14rem), 62rem);
    }
    .panel {
        border-right: 1px solid var(--color-border);
    }
    .grip {
        display: none;
    }
    .composer :global(.rich .ProseMirror) {
        max-width: 100%;
        font-size: 0.9rem;
        overflow-wrap: anywhere;
    }
    .composer :global(.rich .ProseMirror pre) {
        white-space: pre-wrap;
    }
    .composer :global(.rich .btn-icon) {
        width: 1.85rem;
        height: 1.85rem;
        padding: 0;
    }
    .composer :global(.rich [id^="editor-wrapper-"] > .flex) {
        gap: 0;
    }
    .composer :global(.rich [id^="editor-wrapper-"] > .flex > div) {
        padding: 0 0.15rem;
        gap: 0.1rem;
    }
    @container (max-width: 960px) {
        .duration {
            display: none;
        }
    }
    @container (max-width: 710px) {
        .workbench {
            grid-template-columns: minmax(0, 1fr);
            grid-template-rows: minmax(0, 49%) minmax(0, 1fr);
            height: max(38rem, calc(100svh - 12rem));
        }
        .workbench.expanded {
            grid-template-rows: minmax(0, 30%) minmax(0, 1fr);
        }
        .map-side {
            grid-row: 1;
        }
        .panel {
            grid-row: 2;
            border-right: 0;
            border-top: 1px solid var(--color-border);
        }
        .grip {
            display: grid;
            height: 1rem;
            place-items: center;
        }
        .grip span {
            width: 2.5rem;
            height: 0.25rem;
            border-radius: 1rem;
            background: color-mix(in srgb, var(--color-muted-foreground) 35%, transparent);
        }
        .map-bar,
        .map-footer {
            font-size: 0.75rem;
            padding: 0.35rem 0.6rem;
        }
        .map-footer > span {
            display: none;
        }
        .expanded .map-bar,
        .expanded .map-footer {
            display: none;
        }
        .panel :global([data-testid="waypoint-panel"] > div:first-child) {
            padding: 0.625rem 0.75rem;
        }
        .panel :global([data-testid="waypoint-list"] li > button) {
            padding-block: 0.5rem;
        }
    }
</style>
