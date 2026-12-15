<script lang="ts">
    import type { InstanceSettings } from "#lib/models/instance_settings.ts";
    import { _ } from "svelte-i18n";
    import VoyageTrack from "./logo/voyage_track.svelte";

    let { instance }: { instance?: InstanceSettings } = $props();
    const instanceLinks = $derived(
        [
            { label: "imprint", href: instance?.imprint_url },
            { label: "privacy-policy", href: instance?.privacy_url },
            { label: "terms-of-service", href: instance?.terms_url },
            { label: "contact", href: instance?.contact_url },
        ].filter((link) => link.href),
    );
</script>

<footer class="platform-footer mx-auto w-full max-w-7xl space-y-3 px-4 py-5 sm:px-8">
    <div class="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
        <a href="/" aria-label="VoyageTrack" class="w-40 shrink-0 [&>svg]:w-full [&>svg]:h-auto"><VoyageTrack /></a>
        <nav aria-label={$_("resources")} class="flex flex-wrap items-center gap-x-6 gap-y-1 text-sm">
            <a href="/trails">{$_("publishing-plaza-title")}</a>
            {#each instanceLinks as link}
                <a href={link.href}>{$_(link.label)}</a>
            {/each}
            <a href="/#about">{$_("about")}</a>
            <a href="https://github.com/g-dxw/VoyageTrack">GitHub</a>
        </nav>
    </div>
    <nav aria-label={$_("related-sites")} class="related-sites flex flex-wrap items-center gap-x-6 gap-y-1 text-sm">
        <span class="font-medium">{$_("related-sites")}</span>
        <a href="https://outdoors.cqaiclub.online/">{$_("bayu-outdoors")}</a>
        <a href="https://hiking.cqaiclub.online/">TUCLUB</a>
    </nav>
    <p class="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-content/60"><span>{$_("publishing-open-source-credit")}</span><a href="https://github.com/open-wanderer/wanderer" class="underline underline-offset-4">wanderer</a><span aria-hidden="true">·</span><a href="https://github.com/g-dxw/VoyageTrack/blob/main/LICENSE" class="underline underline-offset-4">AGPL-3.0</a><span aria-hidden="true">·</span><a href="https://pocketbase.io/" class="underline underline-offset-4">PocketBase</a><span aria-hidden="true">·</span><a href="https://www.meilisearch.com/" class="underline underline-offset-4">Meilisearch</a></p>
</footer>

<style>
    .platform-footer { color: rgb(var(--content)); border-top: 1px solid rgb(var(--separator)); }
    .platform-footer a { display: inline-flex; min-height: 2.75rem; align-items: center; overflow-wrap: anywhere; text-underline-offset: .3rem; }
    .platform-footer a:hover { text-decoration: underline; }
    .related-sites a:focus-visible { outline: 2px solid currentColor; outline-offset: 4px; border-radius: .25rem; }
</style>
