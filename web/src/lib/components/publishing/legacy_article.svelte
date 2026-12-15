<script lang="ts">
    import type { Trail } from "#lib/models/trail.ts";
    import { sanitizeHTML, sanitizeWaypointHTML } from "#lib/util/sanitize_html.ts";
    import { getFileURL } from "#lib/util/file_util.ts";
    import { formatDistance, formatElevation, formatTimeHHMM } from "#lib/util/format_util.ts";
    import { _ } from "svelte-i18n";
    import type { RecordModel } from "pocketbase";
    let { trail }: {trail: Trail} = $props();
    let failed = $state<Record<string,boolean>>({});
</script>
<article class="space-y-6" data-testid="legacy-article">
    <dl class="grid grid-cols-2 gap-4 rounded-xl border border-input-border p-4 sm:grid-cols-4"><div><dt class="text-sm text-content/60">{$_("distance")}</dt><dd class="mt-1 font-semibold">{formatDistance(trail.distance)}</dd></div><div><dt class="text-sm text-content/60">{$_("publishing-recorded-duration")}</dt><dd class="mt-1 font-semibold">{formatTimeHHMM(trail.duration)}</dd></div><div><dt class="text-sm text-content/60">{$_("elevation-gain")}</dt><dd class="mt-1 font-semibold">{formatElevation(trail.elevation_gain)}</dd></div><div><dt class="text-sm text-content/60">{$_("elevation-loss")}</dt><dd class="mt-1 font-semibold">{formatElevation(trail.elevation_loss)}</dd></div></dl>
    {#if trail.description}<section class="prose max-w-none dark:prose-invert wrap-anywhere">{@html sanitizeHTML(trail.description)}</section>{:else}<p class="rounded-xl bg-input-background p-4 text-content/70">{$_("publishing-legacy-no-description")}</p>{/if}
    {#if trail.photos?.length}<section class="grid gap-4 sm:grid-cols-2">{#each trail.photos as photo}{@const source = getFileURL(trail as Trail & RecordModel, photo)}<figure class="overflow-hidden rounded-xl border border-input-border bg-input-background">{#if !failed[source]}<img src={source} alt={trail.name} width="960" height="640" class="aspect-[3/2] w-full object-cover" loading="lazy" onerror={() => failed = {...failed,[source]:true}} />{:else}<div class="flex aspect-[3/2] items-center justify-center p-4 text-sm text-content/60">{$_("publishing-image-unavailable")}</div>{/if}</figure>{/each}</section>{/if}
    {#if trail.expand?.waypoints_via_trail?.length}<section class="space-y-4"><h2 class="text-2xl font-semibold">{$_("publishing-route-points")}</h2>{#each trail.expand.waypoints_via_trail as point,index}<section class="space-y-3 rounded-xl border border-input-border p-4"><h3 class="text-xl font-semibold wrap-anywhere">{point.name || $_("publishing-unnamed-point",{values:{number:index+1}})}</h3><div class="prose max-w-none dark:prose-invert wrap-anywhere">{@html sanitizeWaypointHTML(point.description)}</div><p class="text-sm text-content/60">{point.lat.toFixed(5)}, {point.lon.toFixed(5)}</p></section>{/each}</section>{/if}
</article>
