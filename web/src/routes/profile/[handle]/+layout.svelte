<script lang="ts">
    import { refreshAll } from "$app/navigation";
    import { page } from "$app/state";
    import { _, locale } from "svelte-i18n";
    import User from "@lucide/svelte/icons/user-round";
    import Route from "@lucide/svelte/icons/route";
    import Chart from "@lucide/svelte/icons/chart-no-axes-combined";
    import Edit from "@lucide/svelte/icons/pencil";
    import UserPlus from "@lucide/svelte/icons/user-round-plus";
    import Check from "@lucide/svelte/icons/check";
    import Calendar from "@lucide/svelte/icons/calendar-days";
    import * as Card from "#lib/components/ui/card/index.ts";
    import * as Avatar from "#lib/components/ui/avatar/index.ts";
    import { Button } from "#lib/components/ui/button/index.ts";
    import { Alert } from "#lib/components/ui/alert/index.ts";
    import { Separator } from "#lib/components/ui/separator/index.ts";
    import MetaTags from "#lib/components/base/meta_tags.svelte";
    import ProfileShareModal from "#lib/components/profile/profile_share_modal.svelte";
    import { follows_create, follows_delete } from "#lib/stores/follow_store.ts";
    import { currentUser } from "#lib/stores/user_store.ts";
    import { show_toast } from "#lib/stores/toast_store.svelte.ts";
    import { sanitizeHTML } from "#lib/util/sanitize_html.ts";
    import { getFileURL } from "#lib/util/file_util.ts";
    import type { Profile } from "#lib/models/profile.ts";
    import type { LayoutProps } from "./$types";

    let { data, children }: LayoutProps = $props();
    const profile: Profile = $derived(data.profile);
    const home = $derived(`/profile/${page.params.handle}`);
    const own = $derived(data.isOwnProfile);
    const overview = $derived(page.url.pathname === home);
    const joined = $derived(profile.createdAt ? new Date(profile.createdAt) : null);
    const icon = $derived(
        own && $currentUser?.avatar ? getFileURL($currentUser, $currentUser.avatar, "300x300") : profile.icon
    );
    const links = $derived([
        { text: $_(own ? "my-profile" : "profile"), href: home, icon: User },
        { text: own ? $_("my-trails") : $_("trail", { values: { n: 2 } }), href: `${home}/trails`, icon: Route },
        { text: $_("statistics"), href: `${home}/stats`, icon: Chart },
    ]);
    const title = $derived(links.find((link) => link.href === page.url.pathname)?.text ?? $_(page.params.type ?? "profile"));
    let followLoading = $state(false);

    async function follow() {
        if (!$currentUser || followLoading || own) return;
        followLoading = true;
        try {
            if (data.follow) await follows_delete(data.follow);
            else await follows_create(profile.id);
            await refreshAll();
        } catch {
            show_toast({ type: "error", icon: "close", text: $_("personal-follow-error") });
        } finally {
            followLoading = false;
        }
    }
</script>

<MetaTags
    title={`${title} · ${profile.username} · VoyageTrack`}
    openGraph={{
        title: profile.username,
        description: profile.bio,
        url: `${page.url.origin}${home}`,
        type: "profile",
        profile: { username: profile.preferredUsername },
        images: [
            {
                url:
                    profile.icon ||
                    `https://api.dicebear.com/7.x/initials/svg?seed=${encodeURIComponent(profile.preferredUsername)}&backgroundType=gradientLinear`,
            },
        ],
    }}
/>

{#snippet identity()}
    <Card.Root>
        <Card.Content class="flex flex-wrap items-center gap-x-5 gap-y-4 py-1 sm:px-6 sm:py-2">
            <Avatar.Root class="size-16 sm:size-20">
                {#if icon}<Avatar.Image src={icon} alt={$_("avatar")} />{/if}
                <Avatar.Fallback class="bg-accent text-2xl font-semibold text-accent-foreground">
                    {profile.preferredUsername.slice(0, 2).toUpperCase()}
                </Avatar.Fallback>
            </Avatar.Root>
            <div class="min-w-0 flex-1 space-y-1 wrap-anywhere">
                {#if own}<h2 class="text-2xl font-semibold">{profile.username}</h2>{:else}<h1 class="text-2xl font-semibold">
                        {profile.username}
                    </h1>{/if}
                <p class="text-muted-foreground">{profile.acct}</p>
                {#if joined && !Number.isNaN(joined.valueOf())}
                    <p class="flex flex-wrap items-center gap-x-1.5 text-sm text-muted-foreground">
                        <Calendar class="size-4" />{$_("joined")}
                        {joined.toLocaleDateString($locale ?? undefined, { dateStyle: "medium", timeZone: "UTC" })}
                    </p>
                {/if}
            </div>
            <div class="flex items-center justify-around gap-2 max-sm:w-full sm:gap-5">
                {#each ["following", "followers"] as type, index}
                    {#if index}<Separator orientation="vertical" class="data-vertical:h-9" />{/if}
                    <a
                        class="min-w-20 rounded-lg px-2 py-1 text-center hover:bg-muted focus-visible:outline-primary aria-[current=page]:text-accent-foreground"
                        href={`${home}/users/${type}`}
                        aria-current={page.params.type === type ? "page" : undefined}
                    >
                        <span class="block text-2xl font-semibold tabular-nums">
                            {type === "following" ? profile.following : profile.followers}
                        </span>
                        <span class="text-muted-foreground">{$_(type)}</span>
                    </a>
                {/each}
            </div>
            {#if !own && data.user}
                <Button
                    onclick={follow}
                    variant={data.follow ? "outline" : "default"}
                    disabled={followLoading}
                    class="max-sm:w-full"
                >
                    {#if data.follow}<Check />{$_(
                            data.follow.status === "accepted" ? "following" : "follow-request-pending"
                        )}
                    {:else}<UserPlus />{$_("follow")}{/if}
                </Button>
            {/if}
        </Card.Content>
        {#if overview}
            <Separator />
            <Card.Content class="space-y-2 sm:px-6">
                <h2 class="text-base font-semibold">{$_("personal-about")}</h2>
                {#if profile.bio}
                    <div class="prose max-w-none wrap-anywhere dark:prose-invert">{@html sanitizeHTML(profile.bio)}</div>
                {:else if own}
                    <Button variant="link" class="px-0" href="/settings/profile"><Edit />{$_("add-bio")}</Button>
                {:else}
                    <p class="text-muted-foreground">
                        {$_("empty-bio", { values: { username: profile.preferredUsername } })}
                    </p>
                {/if}
            </Card.Content>
        {/if}
        {#if profile.error}
            <Card.Content><Alert variant="destructive">{profile.acct} {$_("profile-cached-data")}</Alert></Card.Content>
        {/if}
    </Card.Root>
{/snippet}

{#if own && page.route.id === "/profile/[handle]/trails/publish/[id]"}
    {@render children()}
{:else if own}
    <header class="flex flex-wrap items-center justify-between gap-3">
        <h1 class="text-3xl font-semibold tracking-tight">{title}</h1>
        {#if overview}
            <div class="flex flex-wrap gap-2">
                <ProfileShareModal url={`${page.url.origin}${home}`} />
                <Button href="/settings/profile"><Edit />{$_("edit-profile")}</Button>
            </div>
        {/if}
    </header>
    {#if overview}{@render identity()}{/if}
    {@render children()}
{:else}
    <main class="min-h-[calc(100svh-var(--app-header-height))] border-t border-border bg-workspace text-foreground">
        <div class="mx-auto max-w-6xl space-y-5 px-4 py-6 sm:px-8">
            {@render identity()}
            <nav aria-label={$_("profile")} class="flex flex-wrap gap-1">
                {#each links as link (link.href)}
                    {@const active = page.url.pathname === link.href}
                    <Button
                        href={link.href}
                        variant={active ? "secondary" : "ghost"}
                        aria-current={active ? "page" : undefined}
                    >
                        <link.icon />{link.text}
                    </Button>
                {/each}
            </nav>
            {@render children()}
        </div>
    </main>
{/if}
