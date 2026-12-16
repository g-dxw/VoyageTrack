<script lang="ts">
    import { _ } from "svelte-i18n";
    import * as Card from "#lib/components/ui/card/index.ts";
    import * as Empty from "#lib/components/ui/empty/index.ts";
    import { Button } from "#lib/components/ui/button/index.ts";
    import StatusBadge from "#lib/components/operations/status_badge.svelte";
    import Route from "@lucide/svelte/icons/route";
    import Inbox from "@lucide/svelte/icons/inbox";
    import Star from "@lucide/svelte/icons/star";
    import ArrowRight from "@lucide/svelte/icons/arrow-right";
    import ChevronRight from "@lucide/svelte/icons/chevron-right";
    import Upload from "@lucide/svelte/icons/upload";
    import type { PageProps } from "./$types";

    let { data }: PageProps = $props();
    const totals = $derived(
        [
            { count: data.recent?.count, label: "operations-my-trails", href: "/operations", icon: Route },
            { count: data.pending?.count, label: "workspace-queue", href: "/admin/reviews?status=pending", icon: Inbox },
            { count: data.featuredCount, label: "workspace-featured", href: "/admin/featured", icon: Star },
        ].filter((item) => item.count != null)
    );
</script>

<svelte:head><title>{$_("workspace-overview")} · VoyageTrack</title></svelte:head>
<header class="flex flex-wrap items-center justify-between gap-3">
    <h1 class="text-3xl font-semibold tracking-tight">{$_("workspace-overview")}</h1>
    {#if data.recent}
        <Button size="lg" href="/operations/new"><Upload />{$_("operations-new-trail")}</Button>
    {:else if data.pending}
        <Button size="lg" href="/admin/reviews">{$_("publishing-review-title")}<ArrowRight /></Button>
    {:else if data.featuredCount !== null}
        <Button size="lg" href="/admin/featured">{$_("featured-admin-title")}<ArrowRight /></Button>
    {/if}
</header>
{#if data.siteAdminUserID && data.siteAdminUserID === data.user?.id}
    <Card.Root>
        <Card.Header><h2 class="font-semibold">{$_("site-settings")}</h2></Card.Header>
        <Card.Content class="flex flex-wrap gap-2">
            {#each ["map", "search", "categories"] as section}
                <Button variant="outline" href={`/admin/settings/${section}`}>
                    {$_(`site-${section}`)}<ChevronRight />
                </Button>
            {/each}
        </Card.Content>
    </Card.Root>
{/if}
<div class="grid gap-4 sm:grid-flow-col sm:auto-cols-fr">
    {#each totals as item (item.href)}
        <a href={item.href} class="group rounded-xl focus-visible:outline-primary">
            <Card.Root class="h-full justify-center transition-shadow group-hover:ring-primary/60">
                <Card.Content class="flex items-center gap-4 py-1 md:gap-3 lg:gap-4">
                    <span class="grid size-11 shrink-0 place-items-center rounded-xl bg-accent text-accent-foreground">
                        <item.icon class="size-5" />
                    </span>
                    <div class="min-w-0 flex-1">
                        <p class="text-sm text-muted-foreground">{$_(item.label)}</p>
                        <p class="mt-1 text-3xl leading-none font-semibold tabular-nums">{item.count}</p>
                    </div>
                    <ChevronRight
                        class="size-4 shrink-0 text-muted-foreground group-hover:text-accent-foreground sm:hidden lg:block"
                    />
                </Card.Content>
            </Card.Root>
        </a>
    {/each}
</div>
<div class="grid items-start gap-5 xl:grid-flow-col xl:auto-cols-fr">
    {#if data.recent}
        <Card.Root class="gap-0 pb-0">
            <Card.Header class="flex items-center justify-between border-b border-border">
                <h2 class="font-semibold">{$_("workspace-recent")}</h2>
                <Button variant="link" size="sm" href="/operations">{$_("workspace-all")}<ArrowRight /></Button>
            </Card.Header>
            {#if data.recent.items.length}
                <ul class="divide-y divide-border">
                    {#each data.recent.items as draft (draft.id)}
                        <li>
                            <a class="flex items-center gap-3 px-5 py-4 hover:bg-muted" href={`/operations/${draft.id}`}>
                                <div class="min-w-0 flex-1">
                                    <p class="truncate font-medium">{draft.name || $_("operations-untitled-trail")}</p>
                                    <p class="mt-1 text-xs text-muted-foreground">
                                        {$_("operations-updated")}
                                        {draft.updated.slice(0, 10)}
                                    </p>
                                </div>
                                <StatusBadge status={draft.status} /><ChevronRight
                                    class="size-4 shrink-0 text-muted-foreground"
                                />
                            </a>
                        </li>
                    {/each}
                </ul>
            {:else}
                <Empty.Root class="min-h-52">
                    <Empty.Header>
                        <Empty.Media variant="icon"><Route /></Empty.Media><Empty.Description>
                            {$_("operations-no-trails")}
                        </Empty.Description>
                    </Empty.Header>
                </Empty.Root>
            {/if}
        </Card.Root>
    {/if}
    {#if data.pending}
        <Card.Root class="gap-0 pb-0">
            <Card.Header class="flex items-center justify-between border-b border-border">
                <h2 class="font-semibold">{$_("workspace-queue")}</h2>
                <Button variant="link" size="sm" href="/admin/reviews">{$_("workspace-all")}<ArrowRight /></Button>
            </Card.Header>
            {#if data.pending.items.length}
                <ul class="divide-y divide-border">
                    {#each data.pending.items as review (review.id)}
                        <li>
                            <a class="flex items-center gap-3 px-5 py-4 hover:bg-muted" href={`/admin/reviews/${review.id}`}>
                                <div class="min-w-0 flex-1">
                                    <p class="truncate font-medium">{review.name}</p>
                                    <p class="mt-1 truncate text-xs text-muted-foreground">
                                        {$_("publishing-submitted-by", { values: { name: review.ownerName } })}
                                    </p>
                                </div>
                                <span class="shrink-0 text-accent-foreground">
                                    {$_("publishing-review-open")}
                                </span><ChevronRight class="size-4 shrink-0 text-muted-foreground" />
                            </a>
                        </li>
                    {/each}
                </ul>
            {:else}
                <Empty.Root class="min-h-52">
                    <Empty.Header>
                        <Empty.Media variant="icon"><Inbox /></Empty.Media><Empty.Description>
                            {$_("workspace-no-pending")}
                        </Empty.Description>
                    </Empty.Header>
                </Empty.Root>
            {/if}
        </Card.Root>
    {/if}
</div>
