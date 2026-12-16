<script lang="ts">
    import {
        beforeNavigate,
        goto,
        refreshAll,
    } from "$app/navigation";

    import { page } from "$app/state";
    import { PUBLIC_IS_DEMO } from "$app/env/public";
    import Toast from "#lib/components/base/toast.svelte";
    import PublicShell from "#lib/components/public_shell.svelte";
    import * as Sidebar from "#lib/components/ui/sidebar/index.ts";
    import { Skeleton } from "#lib/components/ui/skeleton/index.ts";
    import WorkspaceShell from "#lib/components/workspace_shell.svelte";
    import { accountNavigation } from "#lib/config/account_navigation.ts";
    import { personalNavigation } from "#lib/config/personal_navigation.ts";
    import PageLoadingBar from "#lib/components/page_loading_bar.svelte";
    import BackgroundTasksDialog from "#lib/components/background_tasks_dialog.svelte";
    import { getPb } from "#lib/pocketbase.ts";
    import { currentUser } from "#lib/stores/user_store.ts";
    import { load_plugin_data_once } from "#lib/stores/plugin_store.ts";
    import { show_toast } from "#lib/stores/toast_store.svelte.ts";
    import { isRouteProtected } from "#lib/util/authorization_util.ts";
    import { onMount, type Snippet } from "svelte";
    import { slide } from "svelte/transition";
    import { _, locale } from "svelte-i18n";
    import "../css/app.css";
    import "../css/components.css";
    import "../css/theme.css";
    import type { LayoutData } from "./$types";

    interface Props {
        data: LayoutData;
        children?: Snippet;
    }

    let { data, children }: Props = $props();
    const account = $derived(accountNavigation(data, $currentUser));
    const personal = $derived(!page.error && !!data.user && (
        page.route.id?.startsWith("/settings/") ||
        (page.route.id?.startsWith("/profile/") && page.data.isOwnProfile === true)
    ));
    const profileHome = $derived(`/profile/${page.params.handle ?? `@${data.user?.username?.toLowerCase()}`}`);
    const workspace = $derived(page.route.id?.startsWith("/(workspace)/") && !page.error);
    // The browser can change accounts in a different tab before the server
    // refresh finishes. Retire the old sidebar, dialogs and private data together.
    const changingViewer = $derived($currentUser !== undefined && $currentUser?.id !== data.user?.id);
    $effect(() => {
        document.documentElement.lang = $locale === "zh" ? "zh-CN" : ($locale ?? "en");
    });

    beforeNavigate((n) => {
        // The server checks full page loads. The target may also be a page that
        // wanderer does not serve, such as an imprint on the same host.
        if (n.willUnload) {
            return;
        }
        if (!$currentUser && isRouteProtected(n.to?.url)) {
            n.cancel();
            goto("/login?r=" + n.to?.url?.pathname);
        }
    });

    onMount(() => {
        try {
            const settingsSaveFailed = sessionStorage.getItem("registration-settings-save-failed");
            sessionStorage.removeItem("registration-settings-save-failed");
            if (settingsSaveFailed === "1") {
                show_toast({ icon: "close", type: "error", text: $_("error-saving-settings") });
            }
        } catch {
            // The notice is optional when browser storage is disabled.
        }
        const isLocalhost = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(location.origin);
        if (page.data.origin != location.origin && !isLocalhost) {
            showWarning = true;
        }
        if (data.user) {
            load_plugin_data_once();
        }
    });

    type AuthIdentity = string | null;

    interface ClientAuthSession {
        identity: AuthIdentity;
        key: string;
    }

    // This is deliberately not reactive. It is a guard against scheduling the
    // same invalidation again when SvelteKit replaces `data` after a load but
    // the server still rejects the client's auth identity.
    let lastRequestedAuthSessionKey: string | undefined;
    let queuedAuthSession: ClientAuthSession | undefined;
    let authRefreshInFlight: Promise<void> | undefined;

    function clientAuthSession(): ClientAuthSession | undefined {
        if ($currentUser === undefined) {
            return undefined;
        }

        const identity = $currentUser?.id ?? null;
        return {
            identity,
            // Include the token so a same-user reauthentication cannot be
            // mistaken for the session whose request is currently in flight.
            key: `${identity ?? ""}\u0000${getPb().authStore.token}`,
        };
    }

    function serverAuthIdentity(): AuthIdentity {
        return data.user?.id ?? null;
    }

    async function runAuthRefreshQueue() {
        while (queuedAuthSession !== undefined) {
            const expectedClientSession = queuedAuthSession;
            queuedAuthSession = undefined;

            try {
                await refreshAll();
            } catch {
                // A later auth or data change may retry a failed load.
                if (
                    clientAuthSession()?.key === expectedClientSession.key &&
                    lastRequestedAuthSessionKey === expectedClientSession.key
                ) {
                    lastRequestedAuthSessionKey = undefined;
                }
                continue;
            }

            const currentClientSession = clientAuthSession();
            const pb = getPb();
            if (currentClientSession?.key === expectedClientSession.key) {
                // The server refresh may rotate the token even when the user ID
                // stays the same. Keep LocalAuthStore aligned with the response
                // cookie, including when the server rejected and cleared it.
                pb.authStore.loadFromCookie(document.cookie);
            } else if (currentClientSession) {
                // A newer login/logout won the race. The older HTTP response may
                // already have overwritten its cookie, so restore the current
                // client session instead of importing the stale response.
                document.cookie = pb.authStore.exportToCookie({
                    httpOnly: false,
                    secure: location.protocol === "https:",
                    sameSite: "Lax",
                });
            }
        }
    }

    function requestAuthRefresh(session: ClientAuthSession): Promise<void> {
        // Keep at most one invalidation in flight. If auth changes during it,
        // the queue performs one follow-up load for the latest session.
        queuedAuthSession = session;
        if (!authRefreshInFlight) {
            authRefreshInFlight = runAuthRefreshQueue().finally(() => {
                authRefreshInFlight = undefined;
                if (queuedAuthSession !== undefined) {
                    void requestAuthRefresh(queuedAuthSession);
                }
            });
        }
        return authRefreshInFlight;
    }

    // PocketBase propagates auth changes between tabs through localStorage.
    // Keep server-loaded data aligned with the client auth identity.
    $effect(() => {
        const clientSession = clientAuthSession();
        if (clientSession === undefined) {
            return;
        }

        if (clientSession.identity === serverAuthIdentity()) {
            lastRequestedAuthSessionKey = undefined;
            return;
        }

        if (clientSession.key !== lastRequestedAuthSessionKey) {
            lastRequestedAuthSessionKey = clientSession.key;
            void requestAuthRefresh(clientSession);
        }
    });

    async function handlePageShow(event: PageTransitionEvent) {
        if (!event.persisted) {
            return;
        }

        // A page restored from the browser's back-forward cache keeps its old
        // JavaScript state. Reload auth from the current cookie before
        // invalidating all server data so private records cannot survive a
        // login/logout that happened while the page was cached.
        const pb = getPb();
        pb.authStore.loadFromCookie(document.cookie);

        const restoredSession = clientAuthSession();
        if (!restoredSession) {
            return;
        }
        lastRequestedAuthSessionKey = restoredSession.key;
        await requestAuthRefresh(restoredSession);
    }

    let hideDemoHint = $state(false);
    let showWarning = $state(false);
</script>

<svelte:window onpageshow={handlePageShow} />

{#if PUBLIC_IS_DEMO === "true" && !hideDemoHint}
    <div
        class="instance-hint flex items-center justify-between bg-amber-200 text-center p-4 text-sm text-black"
        out:slide
    >
        <div></div>
        <span>{$_("demo-instance-hint")}</span>
        <button
            aria-label={$_("close")}
            class="btn-icon self-end"
            onclick={() => (hideDemoHint = true)}
            ><i class="fa fa-close"></i></button
        >
    </div>
{/if}

{#if showWarning}
    <div
        class="instance-hint flex items-center justify-between bg-red-200 text-center p-4 text-sm text-black"
        out:slide
    >
        <div></div>
        <p>
            {$_("origin-warning-current")} <span class="font-mono bg-gray-100"
                >{location.origin}</span
            >
            {$_("origin-warning-configured")}
            <span class="font-mono bg-gray-100">{page.data.origin}</span>{$_("origin-warning-consequence")}
        </p>
        <button
            aria-label={$_("close")}
            class="btn-icon self-end"
            onclick={() => (showWarning = false)}
            ><i class="fa fa-close"></i></button
        >
    </div>
{/if}

<PageLoadingBar class="text-content" />
<Toast />
<BackgroundTasksDialog />

{#if (personal || workspace) && changingViewer}
    <main class="mx-auto min-h-svh max-w-6xl space-y-6 p-6" aria-busy="true">
        <p role="status" class="text-muted-foreground">{$_("session-refreshing")}</p>
        <Skeleton class="h-8 w-40" />
        <Skeleton class="h-48 w-full" />
    </main>
{:else}
    <Sidebar.Provider
        open={data.sidebarOpen}
        class={personal || workspace ? "bg-workspace text-foreground" : "homepage-shell bg-background text-content"}
        style="--sidebar-width: 15rem;"
    >
        {#if workspace}
            {@render children?.()}
        {:else if personal}
            <WorkspaceShell personal {account} home={profileHome} groups={personalNavigation(profileHome, page.url.pathname)}>
                {#key data.user?.id}
                    {@render children?.()}
                {/key}
            </WorkspaceShell>
        {:else}
            <PublicShell {account} instance={data.instance} dismissed={data.dismissedAnnouncement}>
                {@render children?.()}
            </PublicShell>
        {/if}
    </Sidebar.Provider>
{/if}
