<script lang="ts">
    import type { Trail } from "#lib/models/trail.ts";
    import { sanitizeHTML } from "#lib/util/sanitize_html.ts";
    import { getFileURL } from "#lib/util/file_util.ts";
    import { useMapCover } from "#lib/components/trail/cover/track.ts";
    import { _ } from "svelte-i18n";
    let { trail }: { trail: Trail } = $props();
    let failed = $state<Record<string,boolean>>({});
</script>
<article class="space-y-6" data-testid="legacy-article">
    {#if trail.description}<section class="prose max-w-none dark:prose-invert wrap-anywhere">{@html sanitizeHTML(trail.description)}</section>{:else}<p class="rounded-xl bg-input-background p-4 text-content/70">{$_("publishing-legacy-no-description")}</p>{/if}
    {#if trail.photos?.length && !useMapCover(trail)}
        <section class="grid gap-4 sm:grid-cols-2">
            {#each trail.photos as photo}
                {@const source = getFileURL(trail, photo)}
                <figure class="overflow-hidden rounded-xl border border-input-border bg-input-background">
                    {#if !failed[source]}
                        <img src={source} alt={trail.name} width="960" height="640" class="aspect-[3/2] w-full object-cover" loading="lazy" onerror={() => failed = {...failed,[source]:true}} />
                    {:else}
                        <div class="flex aspect-[3/2] items-center justify-center p-4 text-sm text-content/60">{$_("publishing-image-unavailable")}</div>
                    {/if}
                </figure>
            {/each}
        </section>
    {/if}
</article>
