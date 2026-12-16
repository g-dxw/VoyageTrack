<script lang="ts">
    import { page } from "$app/state";
    import { _ } from "svelte-i18n";
    import Activity from "@lucide/svelte/icons/activity";
    import Layers from "@lucide/svelte/icons/layers";
    import ChevronRight from "@lucide/svelte/icons/chevron-right";
    import Loader from "@lucide/svelte/icons/loader-circle";
    import * as Card from "#lib/components/ui/card/index.ts";
    import * as Empty from "#lib/components/ui/empty/index.ts";
    import { Button } from "#lib/components/ui/button/index.ts";
    import FeedCard from "#lib/components/profile/feed_card.svelte";
    import { profile_feed_index } from "#lib/stores/profile_store.ts";
    import { show_toast } from "#lib/stores/toast_store.svelte.ts";
    import { getFileURL } from "#lib/util/file_util.ts";
    import type { PageProps } from "./$types";

    let { data }: PageProps = $props();
    let feed = $derived(data.feed);
    let loading = $state(false);
    const hasMore = $derived(feed && feed.page < feed.totalPages);

    async function loadNextPage() {
        if (!feed || !hasMore || loading) return;
        const current = feed;
        loading = true;
        try {
            const next = await profile_feed_index(page.params.handle!, current.page + 1);
            if (feed === current) feed = { ...next, items: [...current.items, ...next.items] };
        } catch {
            if (feed === current) show_toast({ type: "error", icon: "close", text: $_("personal-activity-error") });
        } finally {
            loading = false;
        }
    }
</script>

<svelte:window
    onscroll={() => {
        if (window.innerHeight + window.scrollY >= 0.8 * document.body.offsetHeight) void loadNextPage();
    }}
/>

<div class="grid min-w-0 gap-5 lg:grid-cols-[minmax(0,2fr)_minmax(16rem,1fr)]">
    <Card.Root class="min-w-0 gap-0 overflow-visible">
        <Card.Header class="border-b border-border"><h2 class="text-base font-semibold">{$_("timeline")}</h2></Card.Header>
        {#if !feed}
            <Empty.Root><Empty.Description>{$_("personal-activity-error")}</Empty.Description></Empty.Root>
        {:else if feed.items.length}
            <div class="divide-y divide-border">
                {#each feed.items as item (item.id)}<FeedCard feedItem={item} profile={data.profile} />{/each}
            </div>
        {:else if !hasMore}
            <Empty.Root class="min-h-48">
                <Empty.Header>
                    <Empty.Media variant="icon"><Activity /></Empty.Media>
                    <Empty.Description>
                        {data.isOwnProfile
                            ? $_("personal-no-activity")
                            : $_("empty-activities", { values: { username: data.profile.preferredUsername } })}
                    </Empty.Description>
                </Empty.Header>
                {#if data.isOwnProfile}<Button href="/trails" variant="outline">
                        {$_("publishing-plaza-title")}<ChevronRight />
                    </Button>{/if}
            </Empty.Root>
        {/if}
        {#if hasMore}
            <Card.Content class="pt-3 text-center">
                <Button variant="outline" disabled={loading} onclick={loadNextPage}>
                    {#if loading}<Loader class="animate-spin" />{/if}{$_("personal-more")}
                </Button>
            </Card.Content>
        {/if}
    </Card.Root>
    <Card.Root class={feed?.items.length ? "min-w-0 gap-0 self-start" : "min-w-0 gap-0"}>
        <Card.Header class="border-b border-border">
            <h2 class="text-base font-semibold">{$_("list", { values: { n: 2 } })}</h2>
        </Card.Header>
        {#if !data.lists}
            <Empty.Root><Empty.Description>{$_("personal-lists-error")}</Empty.Description></Empty.Root>
        {:else if data.lists.length}
            <ul class="divide-y divide-border">
                {#each data.lists as list (list.id)}
                    <li>
                        <a
                            class="flex items-center gap-3 p-4 hover:bg-muted focus-visible:outline-primary"
                            href={`/lists/${page.params.handle}/${list.id}`}
                        >
                            {#if list.avatar}<img
                                    class="size-14 shrink-0 rounded-lg object-cover"
                                    src={getFileURL(list, list.avatar, "600x0")}
                                    alt=""
                                />
                            {:else}<span
                                    class="grid size-14 shrink-0 place-items-center rounded-lg bg-accent text-accent-foreground"
                                >
                                    <Layers class="size-5" />
                                </span>{/if}
                            <span class="min-w-0 flex-1 wrap-anywhere font-medium">{list.name}</span>
                            <ChevronRight class="size-4 shrink-0 text-muted-foreground" />
                        </a>
                    </li>
                {/each}
            </ul>
        {:else}
            <Empty.Root class="min-h-48">
                <Empty.Header>
                    <Empty.Media variant="icon"><Layers /></Empty.Media>
                    <Empty.Description>
                        {data.isOwnProfile
                            ? $_("personal-no-lists")
                            : $_("empty-lists", { values: { username: data.profile.preferredUsername } })}
                    </Empty.Description>
                </Empty.Header>
            </Empty.Root>
        {/if}
    </Card.Root>
</div>
