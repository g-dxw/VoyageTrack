<script lang="ts">
    import type { Trail } from "#lib/models/trail.ts";
    import { formatDistance, formatElevation, formatHTMLAsText } from "#lib/util/format_util.ts";
    import { getFileURL } from "#lib/util/file_util.ts";
    import { Badge } from "#lib/components/ui/badge/index.ts";
    import * as Card from "#lib/components/ui/card/index.ts";
    import Mountain from "@lucide/svelte/icons/mountain-snow";
    import ArrowRight from "@lucide/svelte/icons/arrow-right";
    import Route from "@lucide/svelte/icons/route";
    import TrendingUp from "@lucide/svelte/icons/trending-up";
    import { _ } from "svelte-i18n";
    let { trail }: { trail: Trail } = $props();
    const href = $derived(
        `/trail/view/@${encodeURIComponent(trail.expand?.author?.preferred_username || trail.expand?.author?.username || trail.author) + (trail.domain ? `@${encodeURIComponent(trail.domain)}` : "")}/${trail.id}`
    );
    const photo = $derived(trail.photos?.[trail.thumbnail ?? 0] ?? trail.photos?.[0]);
    const source = $derived(getFileURL(trail, photo, photo?.toLowerCase().endsWith(".svg") ? undefined : "600x0"));
    let failed = $state("");
</script>

<a
    {href}
    data-sveltekit-preload-data="tap"
    class="group min-w-0 rounded-xl focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-primary"
    data-testid="public-trail-card"
>
    <Card.Root class="h-full pt-0 transition-shadow group-hover:shadow-md group-hover:ring-primary/50">
        <div class="relative aspect-[16/9] overflow-hidden bg-muted">
            {#if source && failed !== source}
                <img
                    src={source}
                    alt={trail.name}
                    loading="lazy"
                    width="640"
                    height="360"
                    class="size-full object-cover transition-transform duration-300 motion-safe:group-hover:scale-105"
                    onerror={() => (failed = source)}
                />
            {:else}
                <div class="flex h-full flex-col items-center justify-center gap-2 p-4 text-muted-foreground">
                    <Mountain class="size-12 text-accent-foreground" strokeWidth={1.25} />{$_("publishing-no-cover")}
                </div>
            {/if}
            {#if trail.expand?.category?.name}<Badge
                    variant="outline"
                    class="absolute top-3 left-3 max-w-4/5 bg-background/95"
                >
                    {trail.expand.category.name}
                </Badge>{/if}
        </div>
        <Card.Content class="flex flex-1 flex-col gap-3">
            <h2 class="line-clamp-2 text-xl font-semibold wrap-anywhere group-hover:text-accent-foreground">{trail.name}</h2>
            <p class="line-clamp-2 min-h-10 text-muted-foreground wrap-anywhere">
                {formatHTMLAsText(trail.description || "") || $_("publishing-route-summary-fallback")}
            </p>
            <dl class="mt-auto flex flex-wrap gap-x-5 gap-y-1 font-semibold tabular-nums">
                <div class="flex items-center gap-1.5">
                    <dt><Route class="size-4 text-accent-foreground" /><span class="sr-only">{$_("distance")}</span></dt>
                    <dd>{formatDistance(trail.distance)}</dd>
                </div>
                <div class="flex items-center gap-1.5">
                    <dt>
                        <TrendingUp class="size-4 text-accent-foreground" /><span class="sr-only">
                            {$_("elevation-gain")}
                        </span>
                    </dt>
                    <dd>{formatElevation(trail.elevation_gain)}</dd>
                </div>
            </dl>
            <p class="flex items-center justify-between gap-2 border-t border-border pt-3 text-sm">
                <span class="truncate text-muted-foreground">
                    {trail.expand?.author?.preferred_username || $_("publishing-route-author")}
                </span>
                <span class="inline-flex shrink-0 items-center gap-1 font-medium text-accent-foreground">
                    {$_("publishing-read-route")}<ArrowRight class="size-4" />
                </span>
            </p>
        </Card.Content>
    </Card.Root>
</a>
