<script lang="ts">
    import GPX from "#lib/models/gpx/gpx.ts";
    import ReadonlyMap from "./readonly_map.svelte";
    import { _ } from "svelte-i18n";
    import type { ArticleDocument } from "#lib/models/operations.ts";
    import { articlePoints } from "./map_preview";
    let { source, title, description, downloadLabel, document }: {
        source: string; title: string; description: string; downloadLabel: string; document?: ArticleDocument;
    } = $props();
    const waypoints = $derived(document ? articlePoints(document).waypoints : undefined);
    let gpx = $state<GPX | null>(null);
    let failed = $state(false);
    let attempt = $state(0);
    $effect(() => {
        const controller = new AbortController();
        const currentSource = source;
        void attempt;
        gpx = null; failed = false;
        let disposed = false;
        const timeout = setTimeout(() => { if (!disposed) { failed = true; controller.abort(); } },15000);
        void (async () => {
            try {
                const response = await fetch(currentSource, {signal:controller.signal,cache:"no-store"});
                if (!response.ok) throw new Error("track_unavailable");
                const parsed = GPX.parse(await response.text());
                const hasGeometry = parsed.toGeoJSON(true).features.some(feature => feature.geometry.type === "LineString" && feature.geometry.coordinates.length > 1);
                if (!hasGeometry) throw new Error("track_unavailable");
                if (controller.signal.aborted || disposed) return;
                gpx = parsed;
            } catch { if (!disposed) failed = true; }
            finally { clearTimeout(timeout); }
        })();
        return () => { disposed = true; clearTimeout(timeout); controller.abort(); };
    });
</script>
<section class="space-y-3"><div class="flex flex-wrap items-center justify-between gap-3"><h2 class="text-2xl font-semibold">{title}</h2><a href={source} class="inline-flex min-h-11 items-center text-sm underline underline-offset-4" download>{downloadLabel}</a></div><p class="text-sm text-content/60">{description}</p><div class="h-96 overflow-hidden rounded-xl border border-input-border bg-input-background" aria-busy={!gpx && !failed}>{#if gpx}<ReadonlyMap {gpx} {waypoints} showTerrain={true} showSandboxControl={true} />{:else if failed}<div class="flex h-full flex-col items-center justify-center gap-3 p-6 text-center" role="alert"><p>{$_("publishing-preview-failed")}</p><button class="btn-secondary min-h-11" onclick={() => attempt += 1}>{$_("publishing-retry")}</button></div>{:else}<div class="flex h-full items-center justify-center gap-3 p-6" role="status"><i class="fa fa-spinner animate-spin motion-reduce:animate-none" aria-hidden="true"></i>{$_("publishing-preview-loading")}</div>{/if}</div></section>
