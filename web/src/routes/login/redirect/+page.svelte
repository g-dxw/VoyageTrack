<script lang="ts">
    import { replaceState } from "$app/navigation";
    import { page } from "$app/state";
    import { oauth_login } from "#lib/stores/user_store.ts";
    import { consumeOAuthCallback, type OAuthCallbackErrorKey } from "#lib/util/oauth_callback.ts";
    import { onMount, tick } from "svelte";
    import { _ } from "svelte-i18n";

    import { appCallbackUrl } from "#lib/util/oauth_app_util.ts";
    let { data } = $props();
    let appCallback = $state<string | null>(null);
    const code = page.url.searchParams.get("code");
    let errorKey = $state<OAuthCallbackErrorKey | "app-login-refused" | null>(null);

    async function completeLogin() {
        const params = new URLSearchParams(page.url.search);
        // SvelteKit assigns its router root after the initial mount completes;
        // replaceState updates that root and cannot run synchronously in onMount.
        await tick();
        // Scrub the URL even when browser storage is blocked.
        replaceState(page.url.pathname, page.state);
        if (data.appLoginRefused) {
            errorKey = "app-login-refused";
            return;
        }
        if (data.appLogin) {
            const callback = new URLSearchParams();
            for (const key of ["code", "state", "error", "error_description"]) {
                const value = params.get(key);
                if (value) callback.set(key, value);
            }
            appCallback = appCallbackUrl(callback, navigator.userAgent);
            if (!code) window.location.href = appCallback;
            return;
        }
        let result;
        try {
            result = consumeOAuthCallback(params, sessionStorage);
        } catch {
            // Accessing sessionStorage itself can fail in restricted browsers.
            errorKey = "oauth-storage-unavailable";
            return;
        }

        if (!result.ok) {
            errorKey = result.errorKey;
            return;
        }

        try {
            await oauth_login(result.data);
            window.location.replace("/");
        } catch {
            // Never log the full OAuth error, authorization code or tokens.
            errorKey = "error-during-login";
        }
    }

    onMount(() => {
        void completeLogin();
    });
</script>

<svelte:head>
    <title>{$_("login")} | VoyageTrack</title>
</svelte:head>

<main
    class="flex items-center justify-center"
    style="min-height: calc(100vh - 388px)"
>
    {#if errorKey}
        <div
            role="alert"
            class="rounded-xl bg-input-background-error border border-red-400 m-4 p-5 sm:p-6 max-w-xl space-y-4"
        >
            <h5 class="text-xl font-semibold">{$_("error-during-login")}</h5>
            <p>{$_(errorKey)}</p>
            <a class="btn-secondary inline-flex justify-center" href="/login">{$_("oauth-back-to-login")}</a>
        </div>
    {:else if appCallback && code}
        <div class="max-w-xl space-y-4 p-6">
            <h5 class="text-xl font-semibold">{$_("app-login-confirm-title")}</h5>
            <p>
                {$_("app-login-confirm-text", {
                    values: {
                        provider: data.appLogin?.provider,
                        host: page.url.host,
                    },
                })}
            </p>
            <p class="font-semibold">{$_("app-login-confirm-warning")}</p>
            <a class="btn-primary inline-block" href={appCallback}
                >{$_("app-login-confirm-action")}</a
            >
        </div>
    {:else}
        <div role="status" class="max-w-fit space-y-4 text-center">
            <div aria-hidden="true" class="spinner spinner-dark"></div>
            <h5 class="text-xl font-semibold">{$_("authenticating")}</h5>
        </div>
    {/if}
</main>
