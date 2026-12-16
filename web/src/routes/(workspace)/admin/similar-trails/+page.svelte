<script lang="ts">
    import { invalidate } from "$app/navigation";
    import { _ } from "svelte-i18n";
    import ChevronRight from "@lucide/svelte/icons/chevron-right";
    import Map from "@lucide/svelte/icons/map";
    import Refresh from "@lucide/svelte/icons/refresh-cw";
    import ScanSearch from "@lucide/svelte/icons/scan-search";
    import { Alert } from "#lib/components/ui/alert/index.ts";
    import { Badge } from "#lib/components/ui/badge/index.ts";
    import { Button } from "#lib/components/ui/button/index.ts";
    import * as Card from "#lib/components/ui/card/index.ts";
    import * as Empty from "#lib/components/ui/empty/index.ts";
    import { Skeleton } from "#lib/components/ui/skeleton/index.ts";
    import { trails_show } from "#lib/stores/trail_store.ts";
    import { formatDistance } from "#lib/util/format_util.ts";
    import type { PageProps } from "./$types";

    let { data }: PageProps = $props();
    let refreshing = $state(false);
    let openGroup = $state<string | null>(null);

    async function refresh() {
        refreshing = true;
        openGroup = null;
        try {
            await invalidate("app:similar-trails");
        } finally {
            refreshing = false;
        }
    }

    // Load the map bundle and GPX files only when a group is expanded.
    async function compare(tracks: { id: string }[]) {
        const [{ default: ReadonlyMap }, trails] = await Promise.all([
            import("#lib/components/publishing/readonly_map.svelte"),
            Promise.all(tracks.map(({ id }) => trails_show(id, undefined, undefined, true))),
        ]);
        return { ReadonlyMap, trails };
    }
</script>

<svelte:head><title>{$_("similar-trails-maintenance-title")} · VoyageTrack</title></svelte:head>
<header class="space-y-2">
    <div class="flex flex-wrap items-center justify-between gap-3">
        <h1 class="text-3xl font-semibold tracking-tight">{$_("similar-trails-maintenance-title")}</h1>
        <Button variant="outline" size="lg" onclick={refresh} disabled={refreshing}>
            <Refresh class={refreshing ? "motion-safe:animate-spin" : ""} />
            {$_(refreshing ? "similar-trails-loading" : "similar-trails-scan")}
        </Button>
    </div>
    <p class="text-sm text-muted-foreground">{$_("similar-trails-maintenance-description")}</p>
</header>

{#if data.groups === null}
    <Alert variant="destructive">{$_("error-checking-upload-duplicates")}</Alert>
{:else if !data.groups.length}
    <Card.Root>
        <Empty.Root class="py-12">
            <Empty.Header>
                <Empty.Media variant="icon" class="size-11 bg-accent text-accent-foreground">
                    <ScanSearch class="size-5" />
                </Empty.Media>
                <Empty.Title class="text-base">{$_("similar-trails-empty")}</Empty.Title>
            </Empty.Header>
        </Empty.Root>
    </Card.Root>
{:else}
    {#each data.groups as group (group.id)}
        {@const expanded = openGroup === group.id}
        <Card.Root class="gap-0 py-0">
            <Card.Content class="space-y-2 py-4">
                <div class="flex flex-wrap items-center justify-between gap-2">
                    <h2 class="text-base font-semibold">
                        {$_("similar-trails-group-size", { values: { n: group.tracks.length } })}
                    </h2>
                    <Button
                        variant="outline"
                        aria-expanded={expanded}
                        onclick={() => (openGroup = expanded ? null : group.id)}
                    >
                        <Map />{$_(expanded ? "similar-trails-hide-map" : "similar-trails-show-map")}
                    </Button>
                </div>
                {#if group.indirect}<p class="text-muted-foreground">{$_("similar-trails-indirect-hint")}</p>{/if}
                {#if expanded}
                    {#await compare(group.tracks)}
                        <div class="relative grid h-80 place-items-center" role="status">
                            <Skeleton class="absolute inset-0" />
                            <span class="relative">{$_("similar-trails-map-loading")}</span>
                        </div>
                    {:then map}
                        <div class="h-80 overflow-hidden rounded-lg border border-border sm:h-[26rem]">
                            <map.ReadonlyMap trails={map.trails} activeTrail={null} showTerrain />
                        </div>
                    {:catch}
                        <Alert variant="destructive">{$_("trail-map-open-error")}</Alert>
                    {/await}
                {/if}
            </Card.Content>
            {#each group.tracks as track (track.id)}
                <a
                    class="flex items-center gap-3 border-t border-border px-4 py-3 hover:bg-muted focus-visible:bg-muted"
                    href={track.href}
                >
                    <div class="min-w-0 flex-1 space-y-1">
                        <div class="flex flex-wrap items-center gap-2">
                            <span class="font-medium wrap-anywhere">{track.name}</span>
                            {#if track.suggested}<Badge variant="secondary">
                                    {$_("similar-trails-suggested-target")}
                                </Badge>{/if}
                        </div>
                        <p class="text-xs text-muted-foreground tabular-nums">
                            {formatDistance(track.distance)}{#if track.date}
                                · {track.date.slice(0, 10)}{/if}
                        </p>
                    </div>
                    <ChevronRight class="size-4 text-muted-foreground" />
                </a>
            {/each}
        </Card.Root>
    {/each}
{/if}
