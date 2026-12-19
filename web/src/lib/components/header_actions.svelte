<script lang="ts">
    import { _ } from "svelte-i18n";
    import type { AccountNavigation } from "#lib/config/account_navigation.ts";
    import { theme, toggleTheme } from "#lib/stores/theme_store.ts";
    import { logout } from "#lib/stores/user_store.ts";
    import { getFileURL } from "#lib/util/file_util.ts";
    import LanguageSwitcher from "./language_switcher.svelte";
    import * as Avatar from "./ui/avatar/index.ts";
    import { Button } from "./ui/button/index.ts";
    import * as DropdownMenu from "./ui/dropdown-menu/index.ts";
    import ChevronDown from "@lucide/svelte/icons/chevron-down";
    import ChevronRight from "@lucide/svelte/icons/chevron-right";
    import LayoutDashboard from "@lucide/svelte/icons/layout-dashboard";
    import LogOut from "@lucide/svelte/icons/log-out";
    import Moon from "@lucide/svelte/icons/moon";
    import Settings from "@lucide/svelte/icons/settings";
    import Sun from "@lucide/svelte/icons/sun";

    let { account, surface }: {
        account: AccountNavigation;
        surface: "public" | "workspace" | "drawer";
    } | { surface: "login"; account?: never } = $props();
    const user = $derived(account?.user);
    const items = $derived([
        { text: $_("personal-settings"), href: "/settings/profile", icon: Settings },
        ...(account?.hasWorkspace ? [{ text: $_("workspace-enter"), href: "/admin", icon: LayoutDashboard }] : []),
    ]);

    async function signOut() {
        await logout();
        window.location.assign("/");
    }
</script>

{#snippet themeIcon()}
    {#if $theme === "light"}<Moon />{:else}<Sun />{/if}
{/snippet}

{#if surface === "drawer"}
    <Button variant="ghost" class="justify-start gap-3 px-3 sm:hidden" onclick={toggleTheme}>
        {@render themeIcon()}{$_("toggle-theme")}
    </Button>
    {#if !user}<Button href="/login">{$_("login")}</Button>{/if}
{:else}
    <div class="flex shrink-0 items-center gap-2 sm:gap-3">
        <div class={surface === "workspace" ? "hidden md:flex" : "flex"}><LanguageSwitcher /></div>
        <Button
            variant="ghost"
            size="icon"
            class={surface === "public" ? "hidden sm:inline-flex" : undefined}
            aria-label={$_("toggle-theme")}
            onclick={toggleTheme}
        >
            {@render themeIcon()}
        </Button>
        {#if user}
            <DropdownMenu.Root>
                <DropdownMenu.Trigger>
                    {#snippet child({ props })}
                        <Button
                            {...props}
                            variant="ghost"
                            aria-label={$_("open-user-menu")}
                            class="h-11 min-w-11 gap-1 rounded-full p-1 sm:pr-2 md:h-10"
                        >
                            <Avatar.Root>
                                {#if user.avatar}<Avatar.Image src={getFileURL(user, user.avatar, "100x100")} alt="" />{/if}
                                <Avatar.Fallback class="bg-accent text-xs font-semibold text-accent-foreground">
                                    {user.username?.slice(0, 2).toUpperCase()}
                                </Avatar.Fallback>
                            </Avatar.Root>
                            <ChevronDown class="hidden size-4 text-muted-foreground transition-transform group-aria-expanded/button:rotate-180 sm:block" />
                        </Button>
                    {/snippet}
                </DropdownMenu.Trigger>
                <DropdownMenu.Content align="end" sideOffset={14} class="w-48 max-w-[calc(100vw-2rem)]">
                    {#if account?.profileHome}
                        <DropdownMenu.Item class="min-h-11 cursor-pointer gap-2 px-2 md:min-h-10">
                            {#snippet child({ props })}
                                <a {...props} href={account.profileHome}>
                                    <span class="truncate font-semibold" title={user.username}>{user.username}</span>
                                    <span class="ml-auto flex max-w-3/5 shrink-0 items-center gap-0.5 text-xs text-muted-foreground">
                                        {$_("user-center")}<ChevronRight class="size-3.5" />
                                    </span>
                                </a>
                            {/snippet}
                        </DropdownMenu.Item>
                        <DropdownMenu.Separator />
                    {/if}
                    {#each items as item (item.href)}
                        <DropdownMenu.Item class="min-h-11 cursor-pointer gap-2 px-2 md:min-h-9">
                            {#snippet child({ props })}
                                <a {...props} href={item.href}><item.icon />{item.text}</a>
                            {/snippet}
                        </DropdownMenu.Item>
                    {/each}
                    <DropdownMenu.Separator />
                    <DropdownMenu.Item class="min-h-11 cursor-pointer gap-2 px-2 md:min-h-9" onSelect={signOut}>
                        <LogOut />{$_("logout")}
                    </DropdownMenu.Item>
                </DropdownMenu.Content>
            </DropdownMenu.Root>
        {:else if surface !== "login"}
            <Button class="hidden h-10 px-4 md:inline-flex" href="/login">{$_("login")}</Button>
        {/if}
    </div>
{/if}
