<script lang="ts">
    import { page } from "$app/state";
    import type { Snippet } from "svelte";
    import { _ } from "svelte-i18n";
    import Info from "@lucide/svelte/icons/info";
    import type { AccountNavigation } from "#lib/config/account_navigation.ts";
    import { publicNavigation } from "#lib/config/public_navigation.ts";
    import type { InstanceSettings } from "#lib/models/instance_settings.ts";
    import AnnouncementBanner from "./announcement_banner.svelte";
    import Footer from "./footer.svelte";
    import HeaderActions from "./header_actions.svelte";
    import VoyageTrack from "./logo/voyage_track.svelte";
    import NavBar from "./nav_bar.svelte";
    import * as Breadcrumb from "./ui/breadcrumb/index.ts";
    import { Button } from "./ui/button/index.ts";
    import { Separator } from "./ui/separator/index.ts";
    import * as Sidebar from "./ui/sidebar/index.ts";

    let { account, instance, dismissed, children }: {
        account: AccountNavigation;
        instance?: InstanceSettings;
        dismissed?: string;
        children: Snippet;
    } = $props();
    const sidebar = Sidebar.useSidebar();
    const path = $derived(page.url.pathname);
    const trailViewer = $derived(page.route.id === "/map/trail/[handle]/[id]" || page.route.id === "/trail/view/[handle]/[id]");
    const groups = $derived(publicNavigation(path));
    const section = $derived.by(() => {
        if (page.error) return String(page.status);
        const current = groups.flatMap((group) => group.items).find((item) => item.active && item.visible);
        if (current) return $_(current.label);
        if (path.startsWith("/profile/")) return $_("profile");
        if (path.startsWith("/lists")) return $_("list", { values: { n: 2 } });
        if (path.startsWith("/login")) return $_("login");
        if (path === "/register") return $_("register");
        if (path.startsWith("/auth/")) return $_("my-account");
        return "VoyageTrack";
    });
</script>

{#if !page.error && (trailViewer || page.route.id === "/login")}
    <!-- Both supply their own navigation. Only the map viewer needs a fixed viewport. -->
    <div class="flex min-w-0 flex-1 flex-col" class:h-dvh={trailViewer}>
        <AnnouncementBanner {instance} {dismissed} />
        {@render children()}
    </div>
{:else}
<NavBar home="/" title="VoyageTrack" navigation={$_("publishing-main-navigation")} navId="nav-bar-links" {groups}>
    {#snippet footer()}
        {#if sidebar.isMobile}<HeaderActions {account} surface="drawer" />{/if}
        <Button href="/#about" variant="ghost" class="h-auto min-h-10 justify-start gap-3 px-3 text-left whitespace-normal" onclick={() => sidebar.setOpenMobile(false)}>
            <Info />{$_("about-instance", { values: { host: "VoyageTrack" } })}
        </Button>
    {/snippet}
</NavBar>

<!-- Public pages supply their own main landmark and content width, including full-bleed maps. -->
<div class="flex min-w-0 flex-1 flex-col">
    <AnnouncementBanner {instance} {dismissed} />
    <header
        data-app-header
        class="home-nav sticky top-0 z-30 flex h-(--app-header-height) shrink-0 items-center gap-2 border-b border-border bg-background px-3 max-[22.5rem]:px-2 md:gap-3 md:px-6"
    >
        <Sidebar.Trigger class="size-11 md:size-9" aria-label={$_("toggle-navigation")} aria-expanded={sidebar.isMobile ? sidebar.openMobile : sidebar.open} />
        <div class="flex min-w-0 flex-1 items-center gap-3">
            <a href="/" aria-label="VoyageTrack" class={["w-32 min-w-0 sm:w-40 [&>svg]:h-auto [&>svg]:w-full", sidebar.open && "md:hidden"]}>
                <VoyageTrack />
            </a>
            <Separator orientation="vertical" class="hidden data-vertical:h-4 md:block" />
            <Breadcrumb.Root class="hidden min-w-0 md:block" aria-label={$_("publishing-breadcrumb")}>
                <Breadcrumb.List class="flex-nowrap">
                    {#if path !== "/"}
                        <Breadcrumb.Item><Breadcrumb.Link href="/">{$_("home")}</Breadcrumb.Link></Breadcrumb.Item>
                        <Breadcrumb.Separator />
                    {/if}
                    <Breadcrumb.Item class="min-w-0"><Breadcrumb.Page class="truncate">{section}</Breadcrumb.Page></Breadcrumb.Item>
                </Breadcrumb.List>
            </Breadcrumb.Root>
        </div>
        <HeaderActions {account} surface="public" />
    </header>
    <div class="@container/public min-w-0 flex-1">
        {@render children()}
    </div>
    <Footer {instance} />
</div>
{/if}
