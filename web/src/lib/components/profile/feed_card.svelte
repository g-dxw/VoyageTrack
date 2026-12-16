<script lang="ts">
    import * as Avatar from "#lib/components/ui/avatar/index.ts";
    import { Button } from "#lib/components/ui/button/index.ts";
    import { Badge } from "#lib/components/ui/badge/index.ts";
    import More from "@lucide/svelte/icons/ellipsis";
    import type { FeedItem } from "#lib/models/feed.ts";
    import type { Profile } from "#lib/models/profile.ts";
    import type { List } from "#lib/models/list.ts";
    import type { Trail } from "#lib/models/trail.ts";
    import { getFileURL, isVideoURL } from "#lib/util/file_util.ts";
    import {
        formatDistance,
        formatElevation,
        formatHTMLAsText,
        formatHTMLAsTextPreview,
        formatTimeHHMM,
        formatTimeSince,
    } from "#lib/util/format_util.ts";
    import {
        displayCategoryIcon,
        displayCategoryName,
        displaySubcategoryIcon,
        displaySubcategoryLabel,
    } from "#lib/util/category_util.ts";
    import { _, locale } from "svelte-i18n";
    import TrailDropdown from "../trail/trail_dropdown.svelte";
    interface Props {
        feedItem: FeedItem;
        profile: Profile;
    }

    let { feedItem, profile }: Props = $props();

    let fullDescription = $state(false);

    const DESCRIPTION_PREVIEW_LENGTH = 100;

    const descriptionPreview = $derived(
        formatHTMLAsTextPreview(feedItem.expand.item.description, DESCRIPTION_PREVIEW_LENGTH)
    );

    const timeSince = $derived(formatTimeSince(new Date(feedItem.created ?? "")));

    const photos = $derived((feedItem.expand.item as Trail).photos);
    const location = $derived((feedItem.expand.item as Trail).location);
    const category = $derived((feedItem.expand.item as Trail).expand?.category);
    const subcategory = $derived((feedItem.expand.item as Trail).expand?.subcategory);

    const trails = $derived((feedItem.expand.item as List).trails);

    // Every entry belongs to this profile. Remote feeds may omit the author
    // expansion or report is_local relative to their own instance.
    const handle = $derived(profile.acct);

    function feedCategoryIcon() {
        if (subcategory) {
            return displaySubcategoryIcon(subcategory, category);
        }

        return displayCategoryIcon(category);
    }
</script>

<article class="feed-card min-w-0 space-y-3 px-4 py-5 wrap-anywhere">
    <div class="feed-card-header flex flex-wrap items-center gap-3">
        <a href={`/profile/${handle}`} class="flex min-w-0 flex-1 items-center gap-3">
            <Avatar.Root size="lg">
                {#if profile.icon}<Avatar.Image src={profile.icon} alt={$_("avatar")} />{/if}
                <Avatar.Fallback class="bg-accent text-accent-foreground">
                    {profile.preferredUsername.slice(0, 2).toUpperCase()}
                </Avatar.Fallback>
            </Avatar.Root>
            <div class="min-w-0">
                <p class="truncate font-semibold">{profile.username}</p>
                <p class="text-xs text-muted-foreground">
                    {$_(`n-${timeSince.unit}-ago`, { values: { n: timeSince.value } })}
                </p>
            </div>
        </a>
        <Badge variant="secondary">{$_(feedItem.type === "trail" ? "trail" : "list", { values: { n: 1 } })}</Badge>
    </div>
    <a class="block" href={(feedItem.type === "trail" ? "/trail/view/" : "/lists/") + `${handle}/${feedItem.item}`}>
        <div class="feed-card-body">
            <h3 class="text-2xl font-semibold mb-2">
                {feedItem.expand.item.name}
            </h3>
            <div class="flex flex-wrap gap-x-8 gap-y-1">
                {#if category}
                    <p>
                        <i class="fa {feedCategoryIcon()} mr-3"></i>{displayCategoryName(category, $locale)}
                        {#if subcategory}
                            <span class="text-muted-foreground">
                                / {displaySubcategoryLabel(subcategory, $locale)}
                            </span>
                        {/if}
                    </p>
                {/if}
                {#if location}
                    <p>
                        <i class="fa fa-location-dot mr-3"></i>{location}
                    </p>
                {/if}
            </div>
            <div class="flex flex-wrap mt-1 gap-x-4 gap-y-2 text-sm text-muted-foreground mb-2">
                <span><i class="fa fa-left-right mr-2"></i>{formatDistance(feedItem.expand.item.distance)}</span>
                <span><i class="fa fa-clock mr-2"></i>{formatTimeHHMM(feedItem.expand.item.duration)}</span>
                <span><i class="fa fa-arrow-trend-up mr-2"></i>{formatElevation(feedItem.expand.item.elevation_gain)}</span>
                <span>
                    <i class="fa fa-arrow-trend-down mr-2"></i>{formatElevation(feedItem.expand.item.elevation_loss)}
                </span>
            </div>
            {#if trails}
                <p class="text-sm text-muted-foreground">
                    {trails.length}
                    {$_("trail", {
                        values: { n: trails.length },
                    })}
                </p>
            {/if}
            {#if photos?.length}
                <div class="grid gap-[1px] {photos.length > 1 ? 'grid-cols-[8fr_5fr]' : 'grid-cols-1'} mt-4">
                    {#each photos.slice(0, 3) as photo, i}
                        {#if isVideoURL(photo)}
                            <!-- svelte-ignore a11y_media_has_caption -->
                            <video
                                class="object-cover h-full max-h-80 w-full"
                                autoplay
                                loop
                                src={getFileURL(
                                    {
                                        collectionId: "trails",
                                        id: feedItem.item,
                                    },
                                    photo
                                )}
                            ></video>
                        {:else}
                            <img
                                class="object-cover h-full max-h-80 w-full"
                                class:row-span-2={i == 0 && photos.length > 2}
                                src={getFileURL(
                                    {
                                        collectionId: "trails",
                                        id: feedItem.item,
                                    },
                                    photo,
                                    "600x0"
                                )}
                                alt=""
                            />
                        {/if}
                    {/each}
                </div>
            {/if}
        </div>
    </a>
    {#if feedItem.expand.item.description?.length}
        <p class="text-sm whitespace-pre-wrap mt-6">
            {!fullDescription ? descriptionPreview.text : formatHTMLAsText(feedItem.expand.item.description)}
            {#if descriptionPreview.truncated && !fullDescription}
                <Button variant="link" size="sm" onclick={() => (fullDescription = true)}>{$_("read-more")}</Button>
            {/if}
        </p>
    {/if}
    {#if feedItem.type == "trail"}
        <div class="feed-card-actions flex items-center justify-end mt-4">
            <TrailDropdown trails={new Set<Trail>([feedItem.expand.item as Trail])} mode="overview">
                {#snippet toggle({ toggleMenu: openDropdown })}
                    <Button variant="ghost" size="icon" onclick={openDropdown} aria-label={$_("trail-actions")}>
                        <More />
                    </Button>
                {/snippet}
            </TrailDropdown>
        </div>
    {/if}
</article>
