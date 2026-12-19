<script lang="ts">
    import CardCover from "./cover/card_cover.svelte";
    import { trailCover } from "./cover/card.ts";
    import type { Trail } from "#lib/models/trail.ts";
    import { currentUser } from "#lib/stores/user_store.ts";
    import { formatDistance, formatElevation, formatTimeHHMM, trailDisplayDuration } from "#lib/util/format_util.ts";
    import { displayCategoryName, displaySubcategoryLabel, displayTrailCategoryIcon } from "#lib/util/category_util.ts";
    import { _, locale } from "svelte-i18n";
    import Chip from "../base/chip.svelte";

    let { trail, fullWidth = false, selected = false, hovered = false }: {
        trail: Trail;
        fullWidth?: boolean;
        selected: boolean;
        hovered: boolean;
    } = $props();
    const cover = $derived(trailCover(trail, { allowVideo: true }));
    const shared = $derived(!!trail.expand?.trail_share_via_trail?.length);
    let expandedTags = $state(false);

    function toggleExpandTags(e: MouseEvent) {
        e.preventDefault();
        e.stopPropagation();
        expandedTags = !expandedTags;
    }
</script>

<div class="trail-card flex w-full min-w-0 cursor-pointer flex-col overflow-hidden rounded-xl border border-input-border bg-card {fullWidth ? '' : 'lg:w-72'}"
    class:hovered class:bg-secondary-hover={selected} role="listitem">
    <CardCover {cover} titleAs="h3" action={$_("publishing-read-route")} />
    {#if cover.kind === "photo" || trail.category || trail.expand?.category || trail.tags.length || $currentUser}
        <div class="space-y-2 p-3 text-sm text-muted-foreground">
            <div class="flex flex-wrap items-center gap-x-3 gap-y-1 empty:hidden">
                {#if trail.expand?.category?.name || trail.category}
                    <span class="min-w-0 wrap-anywhere">
                        <i class="fa {displayTrailCategoryIcon(trail)} mr-1"></i>
                        {displayCategoryName(trail.expand?.category ?? { name: trail.category ?? "" }, $locale)}
                        {#if trail.expand?.subcategory} / {displaySubcategoryLabel(trail.expand.subcategory, $locale)}{/if}
                    </span>
                {/if}
                {#if $currentUser}
                    <span class="ml-auto flex items-center gap-3">
                        <span title={$_(trail.public ? 'public' : 'private')}>
                            <i class="fa {trail.public ? 'fa-globe' : 'fa-lock'}"></i>
                            <span class="sr-only">{$_(trail.public ? 'public' : 'private')}</span>
                        </span>
                        {#if shared}<span title={$_("shared")}><i class="fa fa-share-nodes"></i></span>{/if}
                        {#if trail.like_count > 0}<span title={$_("likes")}><i class="fa fa-heart mr-1"></i>{trail.like_count}</span>{/if}
                    </span>
                {/if}
            </div>
            {#if cover.kind === "photo"}
                <div class="flex flex-wrap gap-x-3 gap-y-1 tabular-nums">
                    <span><i class="fa fa-left-right mr-1"></i>{formatDistance(trail.distance)}</span>
                    <span><i class="fa fa-clock mr-1"></i>{formatTimeHHMM(trailDisplayDuration(trail))}</span>
                    <span><i class="fa fa-arrow-trend-up mr-1"></i>{formatElevation(trail.elevation_gain)}</span>
                    <span><i class="fa fa-arrow-trend-down mr-1"></i>{formatElevation(trail.elevation_loss)}</span>
                    {#if trail.difficulty}<span><i class="fa fa-gauge mr-1"></i>{$_(trail.difficulty)}</span>{/if}
                </div>
            {/if}
            {#if trail.tags.length}
                <div class="flex flex-wrap items-center gap-1">
                    {#each expandedTags ? trail.tags : trail.tags.slice(0, 2) as tag}
                        <Chip text={tag} closable={false} primary={false} />
                    {/each}
                    {#if trail.tags.length > 2}
                        <button onclick={toggleExpandTags} class="hover:underline" type="button" aria-expanded={expandedTags}>
                            {expandedTags ? $_("show-less") : `+${trail.tags.length - 2} ${$_("more")}`}
                        </button>
                    {/if}
                </div>
            {/if}
        </div>
    {/if}
</div>

<style>
    @media (hover: hover) {
        /* The selection checkbox is a sibling of the link, not a child of the artwork. */
        .trail-card.hovered { --show-details: 1; --cover-zoom: 1.07; }
    }
</style>
