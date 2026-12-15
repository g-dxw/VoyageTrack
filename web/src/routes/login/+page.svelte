<script lang="ts">
    import { page } from "$app/state";
    import { PUBLIC_DISABLE_SIGNUP } from "$app/env/public";
    import Button from "#lib/components/base/button.svelte";
    import TextField from "#lib/components/base/text_field.svelte";
    import VoyageTrack from "#lib/components/logo/voyage_track.svelte";
    import type { User } from "#lib/models/user.ts";
    import { show_toast } from "#lib/stores/toast_store.svelte.ts";
    import { login } from "#lib/stores/user_store.ts";
    import { APIError } from "#lib/util/api_util.ts";
    import { validator } from "#lib/vendor/felte-validator-zod/index.ts";
    import { saveOAuthProvider } from "#lib/util/oauth_callback.ts";
    import { createForm } from "felte";
    import { type AuthProviderInfo } from "pocketbase";
    import { _ } from "svelte-i18n";
    import { z } from "zod";
    import type { PageProps } from "./$types";

    let loading: boolean = $state(false);

    let { data: pageData }: PageProps = $props();

    const authProviders = $derived.by(
        () => pageData.authMethods.oauth2.providers,
    );

    const { form, errors, data } = createForm<User>({
        initialValues: {
            id: "",
            username: "",
            password: "",
        },
        extend: validator({
            schema: z.object({
                username: z.string().min(1, "required"),
                password: z
                    .string()
                    .min(1, "required")
                    .max(
                        72,
                        $_("must-be-at-most-n-characters-long", {
                            values: { n: 72 },
                        }),
                    ),
            }),
        }),
        onSubmit: async (newUser) => {
            loading = true;

            try {
                await login(newUser);
                window.location.href = page.url.searchParams.get("r") ?? "/";
            } catch (e) {
                if (
                    e instanceof APIError &&
                    e.message == "Failed to authenticate."
                ) {
                    show_toast({
                        icon: "close",
                        type: "error",
                        text: $_("wrong-username-or-password"),
                    });
                } else {
                    show_toast({
                        icon: "close",
                        type: "error",
                        text: $_("error-during-login"),
                    });
                }
            } finally {
                loading = false;
            }
        },
    });

    function setProvider(event: MouseEvent, provider: AuthProviderInfo) {
        try {
            saveOAuthProvider(sessionStorage, provider);
        } catch {
            event.preventDefault();
            show_toast({
                icon: "close",
                type: "error",
                text: $_("oauth-storage-unavailable"),
            });
        }
    }
</script>

<svelte:head>
    <title>{$_("login")} | VoyageTrack</title>
</svelte:head>
<main class="login-main flex items-center justify-center px-4 py-8 sm:py-12">
    <form
        class="login-panel w-full max-w-sm border border-input-border rounded-xl bg-background p-5 sm:p-6 flex flex-col justify-center items-center gap-5"
        use:form
    >
        <a href="/" aria-label="VoyageTrack" class="w-48 max-w-full [&>svg]:w-full [&>svg]:h-auto"><VoyageTrack /></a>
        <div class="space-y-2 text-center"><h1 class="text-2xl font-semibold">{$_("login")}</h1><p class="text-sm text-content/60">{$_("publishing-login-description")}</p></div>
        {#if page.data.authMethods.password.enabled}
            <div class="space-y-4 w-full">
                <TextField
                    name="username"
                    label="{$_('username')}/{$_('email')}"
                    error={$errors.username}
                ></TextField>
                <div class="flex flex-col">
                    <TextField
                        name="password"
                        label={$_("password")}
                        type="password"
                        error={$errors.password}
                    ></TextField>
                    <a
                        class="text-xs underline decoration-dashed float-end mt-1 self-end"
                        href="/auth/reset">{$_("forgot-your-password")}</a
                    >
                </div>
                <Button
                    primary={true}
                    extraClasses={"min-w-full"}
                    type="submit"
                    {loading}>{$_("login")}</Button
                >
            </div>
            {#if PUBLIC_DISABLE_SIGNUP !== "true"}
                <span
                    >{$_("no-account")}
                    <a class="underline underline-offset-4" href="/register"
                        >{$_("make-one")}</a
                    ></span
                >
            {/if}
        {/if}

        {#if authProviders.length}
            {#if pageData.authMethods.password.enabled}
                <div class="flex gap-4 items-center w-full">
                    <hr class="basis-full border-input-border" />
                    <span class="text-gray-500 uppercase">{$_("or")}</span>
                    <hr class="basis-full border-input-border" />
                </div>
            {/if}
            <div class="w-full space-y-3">
                {#each authProviders as provider}
                    <a
                        href={(provider as any).url}
                        class="btn-secondary inline-flex min-w-full justify-center"
                        onclick={(event) => setProvider(event, provider)}
                    >
                        <img
                            class="w-5 aspect-square mr-4"
                            src={(provider as any).img}
                            alt={$_("provider-logo", { values: { provider: provider.displayName } })}
                        />
                        {$_("login-with-provider", { values: { provider: provider.displayName } })}
                    </a>
                {/each}
            </div>
        {/if}
    </form>
</main>

<style>
    .login-main { min-height: calc(100svh - var(--app-header-height) - 12rem); }
</style>
