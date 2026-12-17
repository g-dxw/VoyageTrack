<script lang="ts">
    import { onMount } from "svelte";
    import { _ } from "svelte-i18n";
    import Bookmark from "@lucide/svelte/icons/bookmark";
    import Download from "@lucide/svelte/icons/download";
    import Share2 from "@lucide/svelte/icons/share-2";
    import Moon from "@lucide/svelte/icons/moon";
    import Sun from "@lucide/svelte/icons/sun";
    import { Button } from "#lib/components/ui/button/index.ts";
    import { theme, toggleTheme } from "#lib/stores/theme_store.ts";
    import { show_toast } from "#lib/stores/toast_store.svelte.ts";
    import { saveAs } from "#lib/util/file_util.ts";
    import type { Trail } from "#lib/models/trail.ts";

    let { trail, name, url }: { trail: Trail; name: string; url: string } = $props();
    const key = $derived(`voyagetrack:bookmark:${trail.id}`);
    const xml = $derived(trail.expand?.gpx_data);
    let saved = $state(false);
    onMount(() => {
        if (!trail.public) return;
        try { saved = !!localStorage.getItem(key); } catch { /* Browser storage may be disabled. */ }
    });
    function bookmark() {
        try {
            if (saved) localStorage.removeItem(key);
            else localStorage.setItem(key, JSON.stringify({ name, url }));
            saved = !saved;
            show_toast({ type: "success", icon: "check", text: $_(saved ? "detail-bookmark-added" : "detail-bookmark-removed") });
        } catch {
            show_toast({ type: "error", icon: "close", text: $_("detail-bookmark-failed") });
        }
    }
    async function share() {
        try {
            if (navigator.share && window.matchMedia("(pointer: coarse)").matches) {
                await navigator.share({ title: name, url });
                return;
            }
            await navigator.clipboard.writeText(url);
            show_toast({ type: "success", icon: "check", text: $_("link-copied") });
        } catch (error) {
            if (error instanceof Error && error.name === "AbortError") return;
            window.prompt($_("copy-link"), url);
        }
    }
</script>

<div class="flex shrink-0 items-center gap-1 sm:gap-2">
    <Button variant="ghost" size="icon" class="size-11 sm:size-10" aria-label={$_('toggle-theme')} title={$_('toggle-theme')} onclick={toggleTheme}>
        {#if $theme === 'light'}<Moon class="size-[18px]" />{:else}<Sun class="size-[18px]" />{/if}
    </Button>
    {#if trail.public}
        <span class="mx-1 hidden h-5 w-px bg-border sm:block"></span>
        {@const label = $_(saved ? 'detail-bookmarked' : 'detail-bookmark')}
        <Button variant="ghost" class="h-11 min-w-11 gap-2 sm:h-10 aria-pressed:text-accent-foreground" aria-label={label} title={label} aria-pressed={saved} onclick={bookmark}>
            <Bookmark class="size-[18px]" fill={saved ? 'currentColor' : 'none'} /><span class="hidden sm:inline">{label}</span>
        </Button>
        <Button variant="ghost" class="h-11 min-w-11 gap-2 sm:h-10" aria-label={$_('share')} title={$_('share-this-trail')} onclick={share}>
            <Share2 class="size-[18px]" /><span class="hidden sm:inline">{$_('share')}</span>
        </Button>
    {/if}
    {#if xml}
        <Button class="h-11 min-w-11 gap-2 rounded-full bg-foreground text-background hover:bg-foreground/85 sm:h-10 sm:px-5 dark:border-border dark:bg-muted dark:text-foreground dark:hover:bg-input" aria-label={$_('download')} title={$_('composer-original')}
            onclick={() => saveAs(new Blob([xml], { type: 'application/gpx+xml' }), `${name}.gpx`)}>
            <Download class="size-[18px]" /><span class="hidden sm:inline">{$_('download')} GPX</span>
        </Button>
    {/if}
</div>
