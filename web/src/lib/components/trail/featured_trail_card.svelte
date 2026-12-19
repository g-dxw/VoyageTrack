<script lang="ts">
    import CardCover from "./cover/card_cover.svelte";
    import { trailCover } from "./cover/card.ts";
    import emptyStateTrailDark from "#lib/assets/svgs/empty_states/empty_state_trail_dark.svg";
    import emptyStateTrailLight from "#lib/assets/svgs/empty_states/empty_state_trail_light.svg";
    import type { FeaturedTrail } from "#lib/models/featured_trail.ts";
    import { formatDistance, formatElevation } from "#lib/util/format_util.ts";
    import { _, locale } from "svelte-i18n";

    let { featured }: { featured: FeaturedTrail } = $props();
    const trail = $derived(featured.trail);
    const cover = $derived(trailCover(trail));
    const reason = $derived(featured.reason?.[$locale?.startsWith("zh") ? "zh" : "en"]);
    const hasDistance = $derived(typeof trail.distance === "number" && Number.isFinite(trail.distance) && trail.distance > 0);
    const hasElevation = $derived(typeof trail.elevation_gain === "number" && Number.isFinite(trail.elevation_gain) && trail.elevation_gain >= 0);
</script>

<a
    href={featured.href}
    aria-label={trail.name}
    class="featured-card group flex h-full min-w-0 flex-col overflow-hidden rounded-xl border border-input-border bg-background text-content"
    data-testid="home-featured-card"
>
    <CardCover {cover} titleAs="h3" action={$_("home-view-trail")} alt={$_("home-featured-photo", { values: { name: trail.name } })}>
        {#snippet fallback()}
            <div class="flex h-full flex-col items-center justify-center gap-2 pb-20 text-sm text-muted-foreground">
                <img class="featured-fallback-light w-2/3" src={emptyStateTrailLight} alt="" loading="lazy" />
                <img class="featured-fallback-dark w-2/3" src={emptyStateTrailDark} alt="" loading="lazy" />
                <span>{$_("home-featured-no-cover")}</span>
            </div>
        {/snippet}
    </CardCover>
    <div class="flex grow flex-col gap-3 p-4">
        {#if reason?.trim()}
            <p class="featured-reason wrap-anywhere">{reason}</p>
        {/if}
        {#if cover.kind === "photo" && (hasDistance || hasElevation)}
            <dl class="flex flex-wrap gap-x-6 gap-y-3">
                {#if hasDistance}
                    <div>
                        <dt class="text-sm">{$_("distance")}</dt>
                        <dd class="font-semibold">{formatDistance(trail.distance)}</dd>
                    </div>
                {/if}
                {#if hasElevation}
                    <div>
                        <dt class="text-sm">{$_("elevation-gain")}</dt>
                        <dd class="font-semibold">{formatElevation(trail.elevation_gain)}</dd>
                    </div>
                {/if}
            </dl>
        {/if}
        <span class="mt-auto inline-flex min-h-11 items-center gap-2 font-semibold">
            {$_("home-view-trail")}
            <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true" focusable="false"><path d="M4 12h15m-6-6 6 6-6 6" /></svg>
        </span>
    </div>
</a>

<style>
    .featured-card {
        transition: background-color 200ms cubic-bezier(.32, .72, 0, 1);
    }

    .featured-card:hover {
        background-color: rgba(var(--secondary-hover));
    }

    .featured-card:active {
        outline: 1px solid rgb(var(--primary));
        outline-offset: -1px;
    }

    .featured-card:focus-visible {
        outline: 2px solid var(--brand-ink);
        outline-offset: 4px;
    }

    .featured-reason {
        text-wrap: pretty;
    }

    .featured-fallback-dark {
        display: none;
    }

    :global(.dark) .featured-fallback-light {
        display: none;
    }

    :global(.dark) .featured-fallback-dark {
        display: block;
    }

    @media (prefers-reduced-motion: reduce) {
        .featured-card {
            transition: none;
        }
    }
</style>
