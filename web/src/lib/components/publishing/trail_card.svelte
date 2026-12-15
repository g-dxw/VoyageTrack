<script lang="ts">
    import type { Trail } from "#lib/models/trail.ts";
    import { formatDistance, formatElevation, formatHTMLAsText } from "#lib/util/format_util.ts";
    import { getFileURL } from "#lib/util/file_util.ts";
    import emptyState from "#lib/assets/svgs/empty_states/empty_state_trail_light.svg";
    import { _ } from "svelte-i18n";
    let { trail }: { trail: Trail } = $props();
    const href = $derived(`/trail/view/@${encodeURIComponent(trail.expand?.author?.preferred_username || trail.expand?.author?.username || trail.author) + (trail.domain ? `@${encodeURIComponent(trail.domain)}` : "")}/${trail.id}`);
    const photo = $derived(trail.photos?.[trail.thumbnail ?? 0] ?? trail.photos?.[0]);
    const source = $derived(getFileURL(trail, photo, photo?.toLowerCase().endsWith(".svg") ? undefined : "600x0"));
    let failed = $state("");
</script>
<a {href} class="group min-w-0 overflow-hidden rounded-xl border border-input-border bg-background transition-colors hover:border-content focus-visible:outline-2 focus-visible:outline-offset-4" data-testid="public-trail-card">
    <div class="relative aspect-[16/9] overflow-hidden bg-input-background">
        {#if source && failed !== source}<img src={source} alt={trail.name} loading="lazy" width="640" height="360" class="h-full w-full object-cover transition-transform duration-300 motion-safe:group-hover:scale-105" onerror={() => failed = source} />{:else}<div class="flex h-full flex-col items-center justify-center gap-2 p-4"><img src={emptyState} alt="" class="h-20 w-32 object-contain" /><span class="text-sm text-content/60">{$_("publishing-no-cover")}</span></div>{/if}
        {#if trail.expand?.category?.name}<span class="absolute left-3 top-3 rounded-md border border-input-border bg-background px-2 py-1 text-xs">{trail.expand.category.name}</span>{/if}
    </div>
    <div class="space-y-3 p-4">
        <h2 class="text-xl font-semibold text-balance wrap-anywhere">{trail.name}</h2>
        <p class="line-clamp-2 min-h-10 text-sm text-content/70 wrap-anywhere">{formatHTMLAsText(trail.description || "") || $_("publishing-route-summary-fallback")}</p>
        <dl class="grid grid-cols-2 gap-3 border-t border-input-border pt-3 text-sm"><div><dt class="text-content/60">{$_("distance")}</dt><dd class="mt-1 font-semibold">{formatDistance(trail.distance)}</dd></div><div><dt class="text-content/60">{$_("elevation-gain")}</dt><dd class="mt-1 font-semibold">{formatElevation(trail.elevation_gain)}</dd></div></dl>
        <p class="flex items-center justify-between gap-2 text-sm"><span class="truncate text-content/60">{trail.expand?.author?.preferred_username || $_("publishing-route-author")}</span><span class="shrink-0 font-medium">{$_("publishing-read-route")} <i class="fa fa-arrow-right ml-1" aria-hidden="true"></i></span></p>
    </div>
</a>
