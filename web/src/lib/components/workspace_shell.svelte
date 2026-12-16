<script lang="ts">
    import { _ } from "svelte-i18n";
    import type { Snippet } from "svelte";
    import type { AccountNavigation } from "#lib/config/account_navigation.ts";
    import NavBar, { type NavigationGroup } from "./nav_bar.svelte";
    import HeaderActions from "#lib/components/header_actions.svelte";
    import Help from "@lucide/svelte/icons/circle-help";
    import LanguageSwitcher from "#lib/components/language_switcher.svelte";
    import * as Sidebar from "#lib/components/ui/sidebar/index.ts";
    import * as Breadcrumb from "#lib/components/ui/breadcrumb/index.ts";
    import { Button } from "#lib/components/ui/button/index.ts";
    import { Separator } from "#lib/components/ui/separator/index.ts";
    import ArrowLeft from "@lucide/svelte/icons/arrow-left";

    let {
        account,
        groups,
        home,
        personal = false,
        children,
    }: {
        account: AccountNavigation;
        groups: NavigationGroup[];
        home: string;
        personal?: boolean;
        children: Snippet;
    } = $props();
    const title = $derived($_(personal ? "user-center" : "workspace-title"));
    const navigation = $derived($_(personal ? "personal-settings" : "publishing-manager-navigation"));
    const sidebar = Sidebar.useSidebar();
    const active = $derived(groups.flatMap((group) => group.items).find((item) => item.active && item.visible));
</script>

<NavBar home={personal ? "/" : home} {title} {navigation} {groups}>
    {#snippet footer()}
        {#if sidebar.isMobile}<LanguageSwitcher />{/if}
        {#if personal}
            <Button
                href="https://wanderer.to/run/installation/quick"
                target="_blank"
                rel="noopener noreferrer"
                variant="ghost"
                class="h-10 justify-start gap-3 px-3"
            >
                <Help />{$_("help")}
            </Button>
        {/if}
        <Button href="/" variant="ghost" class="h-10 justify-start gap-3 px-3"><ArrowLeft />{$_("workspace-back")}</Button>
    {/snippet}
</NavBar>

<Sidebar.Inset class="min-w-0 bg-workspace" data-testid={personal ? "personal-center" : "workspace"}>
    <header
        class="sticky top-0 z-20 flex h-16 shrink-0 items-center gap-3 border-b border-border bg-background px-4 md:px-6"
    >
        <Sidebar.Trigger class="size-11 md:size-9" aria-label={$_("toggle-navigation")} aria-expanded={sidebar.isMobile ? sidebar.openMobile : sidebar.open} />
        <Separator orientation="vertical" class="my-auto data-vertical:h-4" />
        <Breadcrumb.Root class="min-w-0 flex-1" aria-label={title}>
            <Breadcrumb.List class="flex-nowrap">
                <Breadcrumb.Item class="hidden sm:inline-flex">
                    <Breadcrumb.Link href={home}>{title}</Breadcrumb.Link>
                </Breadcrumb.Item>
                <Breadcrumb.Separator class="hidden sm:block" />
                <Breadcrumb.Item class="min-w-0">
                    <Breadcrumb.Page class="truncate">
                        {$_(active?.label ?? (personal ? "my-profile" : "workspace-overview"))}
                    </Breadcrumb.Page>
                </Breadcrumb.Item>
            </Breadcrumb.List>
        </Breadcrumb.Root>
        <HeaderActions {account} surface="workspace" />
    </header>
    <div class="mx-auto w-full min-w-0 max-w-[96rem] space-y-6 p-4 sm:p-6 xl:p-8">
        {@render children()}
    </div>
</Sidebar.Inset>
