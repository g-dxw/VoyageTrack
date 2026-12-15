<script lang="ts">
    import type { Snippet } from "svelte";
    import { _ } from "svelte-i18n";
    let { children, active = "reviews" }: {children?:Snippet;active?:"reviews"|"resources"} = $props();
</script>
<div class="mx-auto flex w-full max-w-screen-2xl flex-col gap-6 px-4 py-6 sm:px-8 lg:flex-row lg:gap-8">
    <aside class="shrink-0 lg:w-48" aria-label={$_("publishing-manager-navigation")}><p class="mb-3 font-semibold">{$_("publishing-manager-workspace")}</p><nav class="flex gap-2 lg:flex-col"><a href="/admin/reviews" class="flex min-h-11 items-center rounded-lg px-3 py-2 font-semibold focus-visible:outline-2 focus-visible:outline-offset-2" class:bg-primary={active === "reviews"} class:text-content-inverse={active === "reviews"} aria-current={active === "reviews" ? "page" : undefined}><i class="fa fa-clipboard-check mr-2" aria-hidden="true"></i>{$_("publishing-review-title")}</a><a href="/admin/resources" class="flex min-h-11 items-center rounded-lg px-3 py-2 font-semibold focus-visible:outline-2 focus-visible:outline-offset-2" class:bg-primary={active === "resources"} class:text-content-inverse={active === "resources"} aria-current={active === "resources" ? "page" : undefined}><i class="fa fa-layer-group mr-2" aria-hidden="true"></i>{$_("publishing-resources-title")}</a></nav></aside><main class="min-w-0 flex-1 space-y-6">{@render children?.()}</main>
</div>
