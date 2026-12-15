<script lang="ts">
    import { page } from "$app/state";
    import { goto } from "$app/navigation";
    import VoyageTrack from "#lib/components/logo/voyage_track.svelte";
    import { theme, toggleTheme } from "#lib/stores/theme_store.ts";
    import { currentUser, logout } from "#lib/stores/user_store.ts";
    import type { AuthRecord } from "pocketbase";
    import { _ } from "svelte-i18n";
    import Drawer from "./base/drawer.svelte";
    import Dropdown from "./base/dropdown.svelte";
    import LanguageSwitcher from "./language_switcher.svelte";

    interface Props {
        user: AuthRecord;
        homeVariant?: boolean;
        homepageEditorUserID?: string | null;
        operationsPermissions?: { userId: string | null; canOperate: boolean; canReview: boolean };
    }
    let { user, homeVariant = false, homepageEditorUserID = null, operationsPermissions = { userId: null, canOperate: false, canReview: false } }: Props = $props();
    const navUser = $derived($currentUser === undefined ? user : $currentUser);
    const currentCapability = $derived(!!navUser && navUser.id === operationsPermissions.userId);
    const canOperate = $derived(currentCapability && operationsPermissions.canOperate);
    const canReview = $derived(currentCapability && operationsPermissions.canReview);
    const canManageHomepage = $derived(!!navUser && navUser.id === homepageEditorUserID);
    const links = $derived([
        { text: $_("home"), href: "/" },
        { text: $_("publishing-plaza-title"), href: "/trails" },
        { text: $_("map"), href: "/map" },
        { text: $_("about"), href: "/#about" },
    ]);
    const accountItems = $derived([
        ...(canOperate ? [{ text: $_("publishing-operator-workspace"), value: "operations", href: "/operations", icon: "route" }] : []),
        ...(canReview ? [{ text: $_("publishing-review-title"), value: "reviews", href: "/admin/reviews", icon: "clipboard-check" }, { text: $_("publishing-resources-title"), value: "resources", href: "/admin/resources", icon: "layer-group" }] : []),
        ...(canManageHomepage ? [{ text: $_("featured-admin-title"), value: "featured", href: "/admin/featured", icon: "star" }] : []),
        { text: $_("profile"), value: "profile", href: `/profile/@${navUser?.username?.toLowerCase() ?? ""}`, icon: "user" },
        { text: $_("settings"), value: "settings", href: "/settings/profile", icon: "cog" },
        { text: $_("logout"), value: "logout", icon: "right-from-bracket" },
    ]);
    let drawerOpen = $state(false);
    function active(href: string) { return href === "/" ? page.url.pathname === "/" : !href.includes("#") && page.url.pathname.startsWith(href); }
    async function signOut() { drawerOpen = false; await logout(); window.location.assign("/"); }
</script>

<Drawer bind:open={drawerOpen}>
    <div class="flex justify-end p-4"><button class="btn-icon" aria-label={$_("close")} onclick={() => drawerOpen = false}><i class="fa fa-close" aria-hidden="true"></i></button></div>
    <nav class="flex flex-col gap-2 px-6" aria-label={$_("publishing-main-navigation")}>
        {#each links as link}<a class="inline-flex min-h-11 items-center rounded-lg px-3 font-medium hover:bg-input-background" href={link.href} aria-current={active(link.href) ? "page" : undefined} onclick={() => drawerOpen = false}>{link.text}</a>{/each}
        {#if canOperate}<a class="btn-primary mt-4 text-center" href="/operations" onclick={() => drawerOpen = false}>{$_("publishing-operator-workspace")}</a>{/if}
        {#if canReview}<a class="btn-secondary mt-2 text-center" href="/admin/reviews" onclick={() => drawerOpen = false}>{$_("publishing-review-title")}</a><a class="min-h-11 px-3 py-3" href="/admin/resources" onclick={() => drawerOpen = false}>{$_("publishing-resources-title")}</a>{/if}
        {#if canManageHomepage}<a class="min-h-11 px-3 py-3" href="/admin/featured" onclick={() => drawerOpen = false}>{$_("featured-admin-title")}</a>{/if}
        <hr class="my-4 border-input-border" />
        <button type="button" class="inline-flex min-h-11 items-center gap-3 rounded-lg px-3 text-left sm:hidden" aria-label={$_("toggle-theme")} onclick={() => toggleTheme()}><i class="fa-regular fa-{$theme === 'light' ? 'sun' : 'moon'}" aria-hidden="true"></i>{$_("toggle-theme")}</button>
        {#if navUser}<a class="min-h-11 px-3 py-3" href="/settings/profile" onclick={() => drawerOpen = false}>{$_("settings")}</a><button class="btn-secondary" onclick={signOut}>{$_("logout")}</button>{:else}<a class="btn-primary text-center" href="/login" onclick={() => drawerOpen = false}>{$_("login")}</a>{/if}
    </nav>
</Drawer>

<nav data-app-header class="platform-nav flex items-center justify-between gap-3 px-4 py-2 sm:px-8" class:home-nav={homeVariant} style="height: var(--app-header-height)" aria-label={$_("publishing-main-navigation")}>
    <a href="/" aria-label="VoyageTrack" class="min-w-0 w-32 shrink-0 sm:w-40 [&>svg]:w-full [&>svg]:h-auto"><VoyageTrack /></a>
    <div id="nav-bar-links" class="hidden items-center gap-6 text-sm lg:flex">
        {#each links as link}<a class="inline-flex min-h-11 items-center font-medium underline-offset-8 hover:underline" href={link.href} aria-current={active(link.href) ? "page" : undefined} class:underline={active(link.href)}>{link.text}</a>{/each}
    </div>
    <div class="flex shrink-0 items-center gap-2 sm:gap-4">
        <LanguageSwitcher />
        <button aria-label={$_("toggle-theme")} class="btn-icon hidden sm:inline-flex" onclick={() => toggleTheme()}><i class="fa-regular fa-{$theme === 'light' ? 'sun' : 'moon'}" aria-hidden="true"></i></button>
        <div class="hidden items-center gap-3 lg:flex">
            {#if canOperate}<a class="btn-primary inline-flex min-h-10 items-center justify-center" href="/operations">{$_("publishing-operator-workspace")}</a>{:else if canReview}<a class="btn-primary inline-flex min-h-10 items-center justify-center" href="/admin/reviews">{$_("publishing-review-title")}</a>{/if}
            {#if navUser}
                <Dropdown items={accountItems} onchange={item => { if (item.value === "logout") void signOut(); else if (item.href) void goto(item.href); }}>
                    {#snippet children({ toggleMenu })}
                        <button aria-label={$_("open-user-menu")} class="inline-flex h-10 min-w-10 items-center justify-center rounded-full border border-input-border bg-content px-2 text-sm font-semibold text-background" onclick={toggleMenu}>{canReview ? "MG" : canOperate ? "OP" : navUser.username?.slice(0, 2).toUpperCase()}</button>
                    {/snippet}
                </Dropdown>
            {:else}<a class="btn-primary inline-flex min-h-10 items-center justify-center" href="/login">{$_("login")}</a>{/if}
        </div>
        <button aria-label={$_("toggle-navigation")} class="btn-icon shrink-0 lg:hidden" onclick={() => drawerOpen = !drawerOpen}><i class="fa fa-bars" aria-hidden="true"></i></button>
    </div>
</nav>

<style>
    .platform-nav { max-width: 80rem; margin-inline: auto; }
    .platform-nav a.btn-primary { min-height: 2.5rem; }
    .home-nav { position: sticky; top: 0; z-index: 30; background: rgb(var(--background)); }
    @media (min-width: 64rem) { .platform-nav { display: grid; grid-template-columns: auto minmax(0, 1fr) auto; gap: 1rem; } #nav-bar-links { justify-self: center; } }
</style>
