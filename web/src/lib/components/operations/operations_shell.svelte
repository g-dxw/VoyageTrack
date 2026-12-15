<script lang="ts">
    import type { Snippet } from "svelte";
    import { _ } from "svelte-i18n";
    let { children, draftId = "", active = "trails" }: { children?: Snippet; draftId?: string; active?: "trails" | "media" } = $props();
</script>

<div class="operations-shell mx-auto flex w-full max-w-screen-2xl flex-col gap-6 px-4 py-6 sm:px-8 lg:flex-row lg:gap-8">
    <aside class="shrink-0 lg:w-48" aria-label={$_("operations-navigation")}>
        <p class="mb-3 font-semibold">{$_("operations-workbench")}</p>
        <nav class="flex gap-2 lg:flex-col">
            <a href="/operations" class="flex min-h-11 items-center rounded-lg px-3 py-2 font-semibold focus-visible:outline-2 focus-visible:outline-offset-2" class:bg-primary={active === "trails"} class:text-content-inverse={active === "trails"} aria-current={active === "trails" ? "page" : undefined}>
                <i class="fa fa-route mr-2" aria-hidden="true"></i>{$_("operations-trails")}
            </a>
            <a href={draftId ? `/operations/${draftId}/media` : "/operations?mode=media"} class="flex min-h-11 items-center rounded-lg px-3 py-2 font-semibold focus-visible:outline-2 focus-visible:outline-offset-2" class:bg-primary={active === "media"} class:text-content-inverse={active === "media"} aria-current={active === "media" ? "page" : undefined}>
                <i class="fa fa-images mr-2" aria-hidden="true"></i>{$_("operations-media-library")}
            </a>
        </nav>
    </aside>
    <main class="min-w-0 flex-1 space-y-6">{@render children?.()}</main>
</div>
