<script lang="ts">
    import * as Avatar from "#lib/components/ui/avatar/index.ts";
    import * as Card from "#lib/components/ui/card/index.ts";
    import * as Empty from "#lib/components/ui/empty/index.ts";
    import { Button } from "#lib/components/ui/button/index.ts";
    import Users from "@lucide/svelte/icons/users-round";
    import ChevronRight from "@lucide/svelte/icons/chevron-right";
    import Loader from "@lucide/svelte/icons/loader-circle";
    import { page } from "$app/state";
    import { profile_follows_index } from "#lib/stores/profile_store.ts";
    import { show_toast } from "#lib/stores/toast_store.svelte.ts";
    import { APIError } from "#lib/util/api_util.ts";
    import { untrack } from "svelte";
    import { _ } from "svelte-i18n";
    let { data } = $props();

    let follows = $state(untrack(() => data.follows));

    $effect(() => {
        page.params.type;
        follows = data.follows;
    });

    let loading: boolean = $state(false);

    let pagination = $derived({
        page: data.follows.page,
        totalPages: data.follows.totalPages,
    });

    // `next` decides when the backend sends it, older backends only send totalPages
    function hasMore(): boolean {
        if ("next" in follows) {
            return !!follows.next;
        }
        return pagination.page < pagination.totalPages;
    }

    async function onListScroll() {
        if (window.innerHeight + window.scrollY >= 0.8 * document.body.offsetHeight && hasMore() && !loading) {
            await loadNextPage();
        }
    }

    async function loadNextPage() {
        if (loading || !hasMore()) return;
        loading = true;
        const nextPage = pagination.page + 1;
        // Navigating to another list replaces `follows`; a response for the
        // old one must not overwrite it or its cursor
        const list = follows;
        try {
            const next = await profile_follows_index(
                page.params.handle!,
                page.params.type as "followers" | "following",
                nextPage,
                fetch,
                list.next || undefined
            );
            if (follows !== list) {
                return;
            }
            follows = { ...next, items: [...list.items, ...next.items] };
            pagination.page = nextPage;
        } catch (e) {
            if (follows !== list) {
                return;
            }
            if (e instanceof APIError) {
                console.error(e);
                show_toast({
                    icon: "close",
                    text: `${e.status}: ${$_("error-loading-users")}`,
                    type: "error",
                });
            }
        } finally {
            loading = false;
        }
    }
</script>

<svelte:window onscroll={onListScroll} />

<Card.Root class="gap-0 py-0">
    {#if !data.isOwnProfile}<Card.Header class="border-b border-border pt-4">
            <h2 class="text-base font-semibold">{$_(page.params.type!)}</h2>
        </Card.Header>{/if}
    {#if follows.items.length}
        <ul class="divide-y divide-border">
            {#each follows.items as follow}
                {@const handle = `@${follow.preferred_username}${follow.is_local ? "" : `@${follow.domain}`}`}
                <li>
                    <a
                        href={`/profile/${handle}`}
                        class="flex items-center gap-3 p-4 hover:bg-muted focus-visible:outline-primary"
                    >
                        <Avatar.Root size="lg">
                            {#if follow.icon}<Avatar.Image src={follow.icon} alt={$_("avatar")} />{/if}
                            <Avatar.Fallback class="bg-accent text-accent-foreground">
                                {follow.preferred_username.slice(0, 2).toUpperCase()}
                            </Avatar.Fallback>
                        </Avatar.Root>
                        <div class="min-w-0 flex-1 wrap-anywhere">
                            <p class="font-semibold">{follow.username}</p>
                            <p class="text-sm text-muted-foreground">{handle}</p>
                        </div>
                        <ChevronRight class="size-4 shrink-0 text-muted-foreground" />
                    </a>
                </li>
            {/each}
        </ul>
    {:else}
        <Empty.Root class="min-h-64">
            <Empty.Header>
                <Empty.Media variant="icon"><Users /></Empty.Media>
                <Empty.Description>{$_(`personal-empty-${page.params.type}`)}</Empty.Description>
            </Empty.Header>
        </Empty.Root>
    {/if}
    {#if hasMore()}
        <Card.Footer class="justify-center">
            <Button variant="outline" onclick={loadNextPage} disabled={loading}>
                {#if loading}<Loader class="animate-spin" />{/if}{$_("personal-more")}
            </Button>
        </Card.Footer>
    {/if}
</Card.Root>
