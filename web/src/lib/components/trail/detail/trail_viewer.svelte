<script lang="ts">
    import { page } from "$app/state";
    import MetaTags from "#lib/components/base/meta_tags.svelte";
    import TrailDetail from "#lib/components/trail/detail/trail_detail.svelte";
    import { publicationAssetURL } from "#lib/components/publishing/article_view.ts";
    import { formatHTMLAsText } from "#lib/util/format_util.ts";
    import { getFileURL } from "#lib/util/file_util.ts";

    import type { loadTrailViewer } from "./load";

    let { data }: { data: Awaited<ReturnType<typeof loadTrailViewer>> } = $props();
    const name = $derived(data.publication?.name || data.trail.name);
    const tags = $derived([...new Set(data.trail.expand?.tags?.map(tag => tag.name) || [])]);
    const coverURL = $derived(publicationAssetURL(data.publication?.assets.find(asset => asset.id === data.publication?.document.coverAssetId)));
    const openGraph = $derived({
        title: name,
        description: data.publication?.document.summary || formatHTMLAsText(data.trail.description || ""),
        url: `${page.url.origin}/map/trail/${encodeURIComponent(page.params.handle!).replaceAll("%40", "@")}/${encodeURIComponent(page.params.id!)}`,
        type: "article",
        article: {
            publishedTime: data.publication?.publishedAt || data.trail.created,
            modifiedTime: data.publication?.publishedAt || data.trail.updated,
            authors: [`${page.url.origin}/profile/${page.params.handle}`], tags,
        },
        images: coverURL ? [{ url: page.url.origin + coverURL }] : data.trail.photos.map(photo => ({
            url: new URL(getFileURL(data.trail, photo), page.url.origin).href,
        })),
    });
</script>

<MetaTags title={`${name} | VoyageTrack`} {openGraph} canonical={data.trail.public ? openGraph.url : undefined} />
{#key data.trail.id}
    <TrailDetail trail={data.trail} publication={data.publication} {name} {tags} url={openGraph.url} />
{/key}
