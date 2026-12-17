<script lang="ts">
    import type { ArticleDocument, Asset, Track } from "#lib/models/operations.ts";
    import { sanitizeHTML } from "#lib/util/sanitize_html.ts";
    import { formatDistance, formatElevation, formatTimeHHMM } from "#lib/util/format_util.ts";
    import { _ } from "svelte-i18n";
    import { assetsForBlock, publicationAssetURL, sectionTitle } from "./article_view";
    import emptyStateTrail from "#lib/assets/svgs/empty_states/empty_state_trail_light.svg";

    interface Props {
        document: ArticleDocument;
        assets: Asset[];
        name?: string;
        track?: Track | null;
        showTitle?: boolean;
        showCoverPlaceholder?: boolean;
    }
    let { document, assets, name = "", track = null, showTitle = true, showCoverPlaceholder = true }: Props = $props();
    const instanceId = $props.id();
    const uid = instanceId.replace(/[^a-zA-Z0-9_-]/g, "");
    const cover = $derived(assets.find(asset => asset.id === document.coverAssetId));
    const coverURL = $derived(publicationAssetURL(cover));
    const sections = $derived(document.blocks.map((block, index) => ({ block, index, title: sectionTitle(block), anchor: `article-${uid}-${index}` })).filter(section => section.title));
    let failed = $state<Record<string, boolean>>({});
</script>

<article class="publishing-article min-w-0 space-y-6" data-testid="article-renderer">
    {#if showTitle && name}<h1 class="text-3xl sm:text-4xl font-bold text-balance wrap-anywhere">{name}</h1>{/if}
    {#if document.summary}<p class="max-w-4xl text-lg text-pretty wrap-anywhere">{document.summary}</p>{/if}
    {#if track}
        <dl class="grid grid-cols-2 gap-4 rounded-xl border border-input-border bg-background p-4 sm:grid-cols-4">
            <div><dt class="text-sm text-content/70">{$_("distance")}</dt><dd class="mt-1 font-semibold">{formatDistance(track.distance)}</dd></div>
            <div><dt class="text-sm text-content/70">{$_("publishing-recorded-duration")}</dt><dd class="mt-1 font-semibold">{formatTimeHHMM(track.duration)}</dd></div>
            <div><dt class="text-sm text-content/70">{$_("elevation-gain")}</dt><dd class="mt-1 font-semibold">{formatElevation(track.elevation_gain)}</dd></div>
            <div><dt class="text-sm text-content/70">{$_("elevation-loss")}</dt><dd class="mt-1 font-semibold">{formatElevation(track.elevation_loss)}</dd></div>
        </dl>
    {/if}
    {#if coverURL && !failed[coverURL]}
        <figure class="overflow-hidden rounded-xl border border-input-border bg-input-background">
            <a href={coverURL} target="_blank" rel="noopener noreferrer" aria-label={$_("publishing-enlarge-image", { values: { name: cover?.title || name } })}>
                <img class="max-h-[36rem] w-full object-contain" src={coverURL} alt={cover?.title || name} width="1280" height="640" onerror={() => failed = { ...failed, [coverURL]: true }} />
            </a>
            {#if cover?.caption}<figcaption class="bg-background px-4 py-3 text-sm text-content/70 wrap-anywhere">{cover.caption}</figcaption>{/if}
        </figure>
    {:else if showCoverPlaceholder || document.coverAssetId}
        <div class="flex aspect-[16/5] min-h-40 flex-col items-center justify-center gap-3 rounded-xl border border-input-border bg-input-background p-6"><img class="h-20 w-32 object-contain" src={emptyStateTrail} alt="" /><p class="text-sm text-content/60">{$_(coverURL ? "publishing-image-unavailable" : track && !document.coverAssetId ? "operations-no-cover" : "publishing-no-cover")}</p></div>
    {/if}
    {#if sections.length}
        <nav class="flex gap-2 overflow-x-auto rounded-xl border border-input-border p-2" aria-label={$_("publishing-article-contents")}>
            {#each sections as section}
                <a class="inline-flex min-h-11 shrink-0 items-center rounded-lg px-3 text-sm font-medium hover:bg-input-background focus-visible:outline-2 focus-visible:outline-offset-2" href={`#${section.anchor}`}>{section.title}</a>
            {/each}
        </nav>
    {/if}
    <div class="space-y-8">
        {#each document.blocks as block, index (block.id)}
            {@const blockAssets = assetsForBlock(block, assets)}
            <section id={`article-${uid}-${index}`} class="scroll-mt-24 min-w-0 space-y-4" data-article-block={block.type}>
                {#if sectionTitle(block)}<h2 class="text-2xl font-semibold text-balance wrap-anywhere">{sectionTitle(block)}</h2>{/if}
                {#if block.type === "text"}
                    <div class="prose max-w-none dark:prose-invert wrap-anywhere">{@html sanitizeHTML(block.html)}</div>
                {:else if block.type === "waypoint" && block.point}
                    <div class="rounded-xl border border-input-border p-4 space-y-3">
                        {#if block.title && block.point.name !== block.title}<h3 class="text-xl font-semibold wrap-anywhere">{block.point.name}</h3>{/if}
                        <div class="prose max-w-none dark:prose-invert wrap-anywhere">{@html sanitizeHTML(block.point.description)}</div>
                        {#if block.point.lat !== undefined && block.point.lon !== undefined}
                            <p class="text-sm text-content/70">{$_("publishing-point-coordinates")}: {block.point.lat.toFixed(5)}, {block.point.lon.toFixed(5)}</p>
                        {/if}
                    </div>
                {/if}
                {#if blockAssets.length}
                    <div class={`grid gap-4 ${blockAssets.length > 1 ? 'sm:grid-cols-2 lg:grid-cols-3' : 'grid-cols-1'}`}>
                        {#each blockAssets as asset (asset.id)}
                            {@const source = publicationAssetURL(asset)}
                            <figure class="min-w-0 overflow-hidden rounded-xl border border-input-border bg-input-background">
                                {#if source && !failed[source]}
                                    <a href={source} target="_blank" rel="noopener noreferrer" aria-label={$_("publishing-enlarge-image", { values: { name: asset.title || asset.filename } })}>
                                        <img class={`w-full ${blockAssets.length > 1 ? 'aspect-[3/2] object-cover' : 'max-h-[36rem] object-contain'}`} src={source} alt={asset.title || asset.filename} loading="lazy" decoding="async" width="960" height="640" onerror={() => failed = { ...failed, [source]: true }} />
                                    </a>
                                {:else}
                                    <div class="flex aspect-[3/2] flex-col items-center justify-center gap-3 p-6"><img class="h-24 w-40 object-contain" src={emptyStateTrail} alt="" /><span class="text-sm">{$_("publishing-image-unavailable")}</span></div>
                                {/if}
                                {#if asset.title || asset.caption}<figcaption class="space-y-1 bg-background p-3 wrap-anywhere">{#if asset.title}<p class="font-medium">{asset.title}</p>{/if}{#if asset.caption}<p class="text-sm text-content/70">{asset.caption}</p>{/if}</figcaption>{/if}
                            </figure>
                        {/each}
                    </div>
                {:else if block.type === "media"}
                    <div class="flex min-h-40 flex-col items-center justify-center gap-3 rounded-xl border border-input-border bg-input-background p-6"><img class="h-20 w-32 object-contain" src={emptyStateTrail} alt="" /><p class="text-sm text-content/70">{$_("publishing-no-image")}</p></div>
                {/if}
            </section>
        {/each}
    </div>
</article>

<style>
    .publishing-article :global(.prose) { overflow-wrap: anywhere; }
    .publishing-article :global(.prose a) { text-decoration: underline; text-underline-offset: .2em; }
    .publishing-article :global(.prose pre) { white-space: pre-wrap; }
</style>
