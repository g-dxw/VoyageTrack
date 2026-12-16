<script lang="ts">
    import { page } from "$app/state";
    import { currentUser } from "#lib/stores/user_store.ts";
    import { accountNavigation } from "#lib/config/account_navigation.ts";
    import WorkspaceShell from "#lib/components/workspace_shell.svelte";
    import Dashboard from "@lucide/svelte/icons/layout-dashboard";
    import Route from "@lucide/svelte/icons/route";
    import Images from "@lucide/svelte/icons/images";
    import Review from "@lucide/svelte/icons/clipboard-check";
    import Star from "@lucide/svelte/icons/star";
    import Storage from "@lucide/svelte/icons/hard-drive";
    import ScanSearch from "@lucide/svelte/icons/scan-search";
    import Plug from "@lucide/svelte/icons/plug-2";
    import MapIcon from "@lucide/svelte/icons/map";
    import Search from "@lucide/svelte/icons/search";
    import Tags from "@lucide/svelte/icons/tags";
    import type { LayoutProps } from "./$types";

    let { data, children }: LayoutProps = $props();
    const account = $derived(accountNavigation(data, $currentUser));
    const { operate, review, siteAdmin, feature } = $derived(account);
    const path = $derived(page.url.pathname);
    const media = $derived(
        path.endsWith("/media") || (path === "/operations" && page.url.searchParams.get("mode") === "media")
    );
    const groups = $derived([
        {
            label: "",
            items: [
                {
                    label: "workspace-overview",
                    href: "/admin",
                    icon: Dashboard,
                    visible: account.hasWorkspace,
                    active: path === "/admin",
                },
            ],
        },
        {
            label: "workspace-content",
            items: [
                {
                    label: "workspace-trails",
                    href: "/operations",
                    icon: Route,
                    visible: operate,
                    active: path.startsWith("/operations") && !media,
                },
                {
                    label: "operations-media-library",
                    href: "/operations?mode=media",
                    icon: Images,
                    visible: operate,
                    active: media,
                },
                {
                    label: "publishing-review-title",
                    href: "/admin/reviews",
                    icon: Review,
                    visible: review,
                    active: path.startsWith("/admin/reviews"),
                },
            ],
        },
        {
            label: "workspace-tools",
            items: [
                {
                    label: "similar-trails-maintenance-title",
                    href: "/admin/similar-trails",
                    icon: ScanSearch,
                    visible: operate,
                    active: path === "/admin/similar-trails",
                },
                {
                    label: "workspace-plugins",
                    href: "/admin/plugins",
                    icon: Plug,
                    visible: operate,
                    active: path === "/admin/plugins" || path === "/settings/plugins/oauth/callback",
                },
            ],
        },
        {
            label: "workspace-site",
            items: [
                {
                    label: "workspace-featured",
                    href: "/admin/featured",
                    icon: Star,
                    visible: feature,
                    active: path === "/admin/featured",
                },
                {
                    label: "publishing-resources-title",
                    href: "/admin/resources",
                    icon: Storage,
                    visible: review,
                    active: path === "/admin/resources",
                },
            ],
        },
        {
            label: "site-settings",
            items: [
                {
                    label: "site-map",
                    href: "/admin/settings/map",
                    icon: MapIcon,
                    visible: siteAdmin,
                    active: path === "/admin/settings/map",
                },
                {
                    label: "site-search",
                    href: "/admin/settings/search",
                    icon: Search,
                    visible: siteAdmin,
                    active: path === "/admin/settings/search",
                },
                {
                    label: "site-categories",
                    href: "/admin/settings/categories",
                    icon: Tags,
                    visible: siteAdmin,
                    active: path === "/admin/settings/categories",
                },
            ],
        },
    ]);
</script>

<WorkspaceShell {account} home="/admin" {groups}>
    {#key data.user?.id}
        {@render children()}
    {/key}
</WorkspaceShell>
