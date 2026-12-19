<script lang="ts">
    import CardCover from "#lib/components/trail/cover/card_cover.svelte";
    import { trailCover } from "#lib/components/trail/cover/card.ts";
    import type { Trail } from "#lib/models/trail.ts";
    import { _ } from "svelte-i18n";

    let { trail }: { trail: Trail } = $props();
    const href = $derived(
        `/map/trail/@${encodeURIComponent(trail.expand?.author?.preferred_username || trail.expand?.author?.username || trail.author) + (trail.domain ? `@${encodeURIComponent(trail.domain)}` : "")}/${trail.id}`
    );
</script>

<a
    {href}
    data-sveltekit-preload-data="tap"
    class="plaza-card block w-full min-w-0 overflow-hidden rounded-xl ring-1 ring-foreground/10 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-primary"
    aria-label="{trail.name} · {$_('publishing-read-route')}"
    data-testid="public-trail-card"
>
    <CardCover cover={trailCover(trail)} action={$_("publishing-read-route")} />
</a>
