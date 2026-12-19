<script lang="ts">
    import CardCover from "./cover/card_cover.svelte";
    import { trailCover } from "./cover/card.ts";
    import type { Trail } from "#lib/models/trail.ts";
    import { currentUser } from "#lib/stores/user_store.ts";
    import {
        formatDistance,
        formatElevation,
        formatHTMLAsText,
        formatTimeHHMM,
        trailDisplayDuration,
    } from "#lib/util/format_util.ts";
    import {
        displayCategoryName,
        displaySubcategoryLabel,
        displayTrailCategoryBadgeIcon,
        displayTrailCategoryIcon,
    } from "#lib/util/category_util.ts";
    import { _, locale } from "svelte-i18n";
    import ShareInfo from "../share_info.svelte";
    import { handleFromRecordWithIRI } from "#lib/util/activitypub_util.ts";
    import Chip from "../base/chip.svelte";

    interface Props {
        trail: Trail;
        showDescription?: boolean;
        compact?: boolean;
        selected: boolean;
        hovered: boolean;
    }

    let {
        trail,
        showDescription = true,
        compact = false,
        selected = false,
        hovered = false,
    }: Props = $props();

    let expandedTags = $state(false);

    function toggleExpandTags(e: MouseEvent) {
        e.preventDefault();
        e.stopPropagation();
        expandedTags = !expandedTags;
    }

</script>

<li
    class="flex gap-8 p-4 rounded-xl border border-input-border cursor-pointer hover:bg-secondary-hover transition-colors items-center"
    class:compact
    class:hovered
    class:bg-secondary-hover={selected}
>
    <div class="shrink-0 {compact ? 'w-12' : 'w-16 sm:w-24'}">
        <CardCover cover={trailCover(trail, { allowVideo: true })} thumbnail />
    </div>
    <div class="min-w-0 basis-full relative">
        <div class="flex items-center justify-between">
            <h4 class="font-semibold text-lg line-clamp-2 wrap-anywhere">
                {trail.name}
            </h4>
            <div class="flex items-center shrink-0 gap-3">
                {#if trail.public && $currentUser}
                    <span class="tooltip" data-title={$_("public")}>
                        <i class="fa fa-globe"></i>
                    </span>
                {/if}
                {#if trail.expand?.trail_share_via_trail?.length}
                    <ShareInfo type="trail" subject={trail}></ShareInfo>
                {/if}
                {#if $currentUser && trail.like_count > 0}
                    <div class="flex items-start gap-x-[2px]">
                        <span class="tooltip" data-title={$_("likes")}>
                            <i class="fa fa-heart"></i>
                        </span>
                        <div
                            class="pointer-events-none left-4 -top-1 text-xs rounded-full bg-content text-content-inverse px-1 text-center"
                        >
                            {trail.like_count}
                        </div>
                    </div>
                {/if}
            </div>
        </div>
        {#if trail.date}
            <p class="text-xs text-gray-500 mb-2">
                {new Date(trail.date).toLocaleDateString($locale ?? undefined, {
                    month: "long",
                    day: "2-digit",
                    year: "numeric",
                    timeZone: "UTC",
                })}
            </p>
        {/if}
        {#if trail.expand?.author}
            <p class="text-xs text-gray-500 mb-2 wrap-anywhere">
                {$_("by")}
                <img
                    class="rounded-full w-5 aspect-square mx-1 inline"
                    src={trail.expand.author.icon ||
                        `https://api.dicebear.com/7.x/initials/svg?seed=${trail.expand.author.preferred_username}&backgroundType=gradientLinear`}
                    alt={$_("avatar")}
                />
                {handleFromRecordWithIRI(trail)}
            </p>
        {/if}
        {#if trail.tags.length && trail.expand?.tags}
            <div class="flex flex-wrap gap-1 mb-2 items-center">
                {#each expandedTags ? trail.expand.tags : trail.expand.tags.slice(0, 2) as tag}
                    <Chip text={tag.name} closable={false} primary={false}
                    ></Chip>
                {/each}

                {#if trail.expand.tags.length > 2}
                    <button
                        onclick={toggleExpandTags}
                        class="text-sm text-gray-500 hover:underline focus:outline-none"
                        type="button"
                    >
                        {#if expandedTags}
                            {$_("show-less")}
                        {:else}
                            +{trail.expand.tags.length - 2} {$_("more")}
                        {/if}
                    </button>
                {/if}
            </div>
        {/if}
        <div class="flex flex-wrap gap-x-4 gap-y-1">
            {#if trail.expand?.category?.name || trail.category}
                <p>
                    <span class="relative mr-3 inline-block w-4 text-center">
                        <i class="fa {displayTrailCategoryIcon(trail)}"></i>
                        {#if displayTrailCategoryBadgeIcon(trail)}
                            <i
                                class="fa {displayTrailCategoryBadgeIcon(
                                    trail,
                                )} absolute -right-1 -top-1 text-[8px]"
                            ></i>
                        {/if}
                    </span>{displayCategoryName(
                        trail.expand?.category ?? { name: trail.category ?? "" },
                        $locale,
                    ) || "-"}
                    {#if trail.expand?.subcategory}
                        <span class="text-gray-500">
                            / {displaySubcategoryLabel(
                                trail.expand.subcategory,
                                $locale,
                            )}
                        </span>
                    {/if}
                </p>
            {/if}
            {#if trail.location}
                <p>
                    <i class="fa fa-location-dot mr-3"></i>{trail.location}
                </p>
            {/if}
            {#if trail.difficulty}
                <p class="whitespace-nowrap">
                    <i class="fa fa-gauge mr-3"></i>{$_(trail.difficulty)}
                </p>
            {/if}
            <p class="whitespace-nowrap">
                <i
                    class="fa {trail.completed
                        ? 'fa-flag-checkered'
                        : 'fa-compass-drafting'} mr-2"
                ></i>
                {$_(trail.completed ? "completed" : "not-completed")}
            </p>
        </div>

        <div class="flex flex-wrap mt-1 gap-x-4 gap-y-2 text-sm text-gray-500">
            <span
                ><i class="fa fa-left-right mr-2"></i>{formatDistance(
                    trail.distance,
                )}</span
            >
            <span
                ><i class="fa fa-clock mr-2"></i>{formatTimeHHMM(
                    trailDisplayDuration(trail),
                )}</span
            >
            <span
                ><i class="fa fa-arrow-trend-up mr-2"></i>{formatElevation(
                    trail.elevation_gain,
                )}</span
            >
            <span
                ><i class="fa fa-arrow-trend-down mr-2"></i>{formatElevation(
                    trail.elevation_loss,
                )}</span
            >
        </div>
        {#if showDescription}
            <p
                class="mt-2 text-sm whitespace-nowrap min-w-0 max-w-full overflow-hidden text-ellipsis basis-full"
            >
                {formatHTMLAsText(trail.description ?? "")}
            </p>
        {/if}
    </div>
</li>

<style>
    @media (hover: hover) {
        .hovered { background-color: rgba(var(--secondary-hover)); }
    }
    .compact { gap: .75rem; overflow-wrap: anywhere; padding: .75rem; }
    .compact :global(.tooltip)::before { right: 0; }
</style>
