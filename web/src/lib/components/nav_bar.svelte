<script module lang="ts">
    import type User from "@lucide/svelte/icons/user-round";

    export type NavigationGroup = {
        label: string;
        items: { label: string; href: string; icon: typeof User; active: boolean; visible: boolean }[];
    };
</script>

<script lang="ts">
    import { afterNavigate } from "$app/navigation";
    import { _ } from "svelte-i18n";
    import type { Snippet } from "svelte";
    import VoyageTrack from "./logo/voyage_track.svelte";
    import * as Sidebar from "./ui/sidebar/index.ts";
    import { Button } from "./ui/button/index.ts";
    import X from "@lucide/svelte/icons/x";

    let { home, title, navigation, navId, groups, footer }: {
        home: string;
        title: string;
        navigation: string;
        navId?: string;
        groups: NavigationGroup[];
        footer: Snippet;
    } = $props();
    const sidebar = Sidebar.useSidebar();
    afterNavigate(() => sidebar.setOpenMobile(false));
</script>

<Sidebar.Root
    class="border-sidebar-border"
    mobileTitle={title}
    mobileDescription={navigation}
    inert={!sidebar.isMobile && !sidebar.open}
>
    <Sidebar.Header class="h-16 flex-row items-center justify-between px-5">
        <a href={home} class="w-40 [&>svg]:w-full [&>svg]:h-auto" aria-label="VoyageTrack"><VoyageTrack /></a>
        {#if sidebar.isMobile}
            <Button variant="ghost" size="icon" aria-label={$_("close")} onclick={() => sidebar.setOpenMobile(false)}>
                <X />
            </Button>
        {/if}
    </Sidebar.Header>
    <Sidebar.Content class="pt-3">
        <nav id={navId} aria-label={navigation}>
            {#each groups as group (group.label)}
                {#if group.items.some((item) => item.visible)}
                    <Sidebar.Group class="px-3">
                        {#if group.label}<Sidebar.GroupLabel class="px-3 text-muted-foreground">
                                {$_(group.label)}
                            </Sidebar.GroupLabel>{/if}
                        <Sidebar.Menu class="gap-1">
                            {#each group.items.filter((item) => item.visible) as item (item.href)}
                                <Sidebar.MenuItem>
                                    <Sidebar.MenuButton
                                        isActive={item.active}
                                        class="h-10 gap-3 rounded-lg px-3 hover:bg-muted data-active:hover:bg-accent data-active:font-semibold [&_svg]:size-[18px]"
                                    >
                                        {#snippet child({ props })}
                                            <a
                                                {...props}
                                                href={item.href}
                                                aria-current={item.active ? "page" : undefined}
                                                data-sveltekit-preload-data={item.href === "/admin/similar-trails"
                                                    ? "tap"
                                                    : undefined}
                                            >
                                                <item.icon /><span>{$_(item.label)}</span>
                                            </a>
                                        {/snippet}
                                    </Sidebar.MenuButton>
                                </Sidebar.MenuItem>
                            {/each}
                        </Sidebar.Menu>
                    </Sidebar.Group>
                {/if}
            {/each}
        </nav>
    </Sidebar.Content>
    <Sidebar.Footer class="border-t border-border p-3">
        {@render footer()}
    </Sidebar.Footer>
</Sidebar.Root>
