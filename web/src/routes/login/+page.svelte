<script lang="ts">
    import { page } from "$app/state";
    import { PUBLIC_DISABLE_SIGNUP } from "$app/env/public";
    import HeaderActions from "#lib/components/header_actions.svelte";
    import VoyageTrack from "#lib/components/logo/voyage_track.svelte";
    import { Button } from "#lib/components/ui/button/index.ts";
    import { Input } from "#lib/components/ui/input/index.ts";
    import { Label } from "#lib/components/ui/label/index.ts";
    import type { User } from "#lib/models/user.ts";
    import { show_toast } from "#lib/stores/toast_store.svelte.ts";
    import { login } from "#lib/stores/user_store.ts";
    import { APIError } from "#lib/util/api_util.ts";
    import { saveOAuthProvider } from "#lib/util/oauth_callback.ts";
    import { translateValidationError } from "#lib/util/validation_i18n.ts";
    import { validator } from "#lib/vendor/felte-validator-zod/index.ts";
    import ArrowRight from "@lucide/svelte/icons/arrow-right";
    import Compass from "@lucide/svelte/icons/compass";
    import Eye from "@lucide/svelte/icons/eye";
    import EyeOff from "@lucide/svelte/icons/eye-off";
    import LoaderCircle from "@lucide/svelte/icons/loader-circle";
    import LockKeyhole from "@lucide/svelte/icons/lock-keyhole";
    import Route from "@lucide/svelte/icons/route";
    import Share2 from "@lucide/svelte/icons/share-2";
    import UserRound from "@lucide/svelte/icons/user-round";
    import { createForm } from "felte";
    import { type AuthProviderInfo } from "pocketbase";
    import { _ } from "svelte-i18n";
    import { z } from "zod";
    import type { PageProps } from "./$types";

    let { data: pageData }: PageProps = $props();
    let loading = $state(false);
    let showPassword = $state(false);
    const passwordEnabled = $derived(pageData.authMethods.password.enabled);
    type LoginProvider = AuthProviderInfo & { url: string; img: string };
    const authProviders = $derived(pageData.authMethods.oauth2.providers as LoginProvider[]);
    const inputClass = "h-13 bg-muted pl-11 md:text-base dark:bg-muted";
    const inputIconClass = "pointer-events-none absolute top-1/2 left-4 size-4.5 -translate-y-1/2 text-muted-foreground";

    const { form, errors } = createForm<User>({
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

    const usernameError = $derived(translateValidationError($errors.username, $_));
    const passwordError = $derived(translateValidationError($errors.password, $_));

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

<div class="grid min-w-0 flex-1 lg:grid-cols-2">
    <aside class="login-scene hidden flex-col justify-between gap-16 p-[4vw] pb-20 text-white lg:flex" aria-hidden="true">
        <p class="flex items-center gap-3 text-xs font-semibold tracking-[0.18em]" lang="en">
            <span class="size-1.5 rounded-full bg-white"></span>TRAILS &amp; STORIES
        </p>
        <div>
            <p class="text-sm font-medium tracking-widest text-white/85">{$_("login-community")}</p>
            <p class="mt-4 max-w-[10em] text-5xl leading-tight font-semibold text-balance">{$_("home-hero-title")}</p>
            <p class="mt-5 text-base text-white/85">{$_("publishing-login-description")}</p>
            <ul class="mt-7 flex flex-wrap gap-x-6 gap-y-3 text-sm text-white/90 [&_svg]:size-4">
                <li class="flex items-center gap-2"><Route />{$_("login-record")}</li>
                <li class="flex items-center gap-2"><Compass />{$_("login-explore")}</li>
                <li class="flex items-center gap-2"><Share2 />{$_("login-share")}</li>
            </ul>
        </div>
    </aside>

    <div class="flex min-w-0 flex-col px-6 max-[22.5rem]:px-4 sm:px-11">
        <header class="flex items-center justify-between gap-2 py-5 sm:py-7">
            <a href="/" aria-label="VoyageTrack" class="w-40 min-w-0 sm:w-48 [&>svg]:h-auto [&>svg]:w-full">
                <VoyageTrack />
            </a>
            <HeaderActions surface="login" />
        </header>

        <main class="flex flex-1 items-start justify-center pt-12 pb-8 sm:items-center sm:py-8">
            <div class="w-full min-w-0 max-w-[26.25rem]">
                <p class="text-sm font-semibold text-accent-foreground">{$_("login-account")}</p>
                <h1 class="mt-4 text-3xl leading-tight font-semibold tracking-tight sm:text-4xl">{$_("login-welcome")}</h1>
                <p class="mt-4 text-sm leading-relaxed text-muted-foreground">{$_("home-user-center-description")}</p>

                {#if passwordEnabled}
                    <form method="post" class="login-panel mt-9 space-y-6" use:form>
                        <div class="space-y-2">
                            <Label for="username" class="gap-1 leading-5">
                                <span aria-hidden="true" class="text-accent-foreground">*</span>{$_("login-identity")}
                            </Label>
                            <div class="relative">
                                <UserRound class={inputIconClass} aria-hidden="true" />
                                <Input
                                    id="username"
                                    name="username"
                                    type="text"
                                    autocomplete="username"
                                    autocapitalize="none"
                                    spellcheck={false}
                                    placeholder={$_("login-identity-placeholder")}
                                    class={inputClass}
                                    required
                                    aria-invalid={!!usernameError}
                                    aria-describedby={usernameError ? "username-error" : undefined}
                                />
                            </div>
                            {#if usernameError}
                                <p id="username-error" role="alert" class="text-xs text-destructive">{usernameError}</p>
                            {/if}
                        </div>
                        <div class="space-y-2">
                            <div class="flex flex-wrap items-center justify-between gap-x-2">
                                <Label for="password" class="gap-1 leading-5">
                                    <span aria-hidden="true" class="text-accent-foreground">*</span>{$_("password")}
                                </Label>
                                <a class="-mt-4 -mb-2 inline-flex min-h-11 items-center pt-2 text-xs text-accent-foreground underline-offset-4 hover:underline" href="/auth/reset">
                                    {$_("forgot-your-password")}
                                </a>
                            </div>
                            <div class="relative">
                                <LockKeyhole class={inputIconClass} aria-hidden="true" />
                                <Input
                                    id="password"
                                    name="password"
                                    type={showPassword ? "text" : "password"}
                                    autocomplete="current-password"
                                    placeholder={$_("login-password-placeholder")}
                                    class="{inputClass} pr-13"
                                    required
                                    aria-invalid={!!passwordError}
                                    aria-describedby={passwordError ? "password-error" : undefined}
                                />
                                <Button
                                    type="button"
                                    variant="ghost"
                                    size="icon"
                                    class="absolute top-1/2 right-1 size-11 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                                    aria-label={showPassword ? $_("hide-password") : $_("show-password")}
                                    aria-controls="password"
                                    onclick={() => (showPassword = !showPassword)}
                                >
                                    {#if showPassword}<Eye class="size-4.5" />{:else}<EyeOff class="size-4.5" />{/if}
                                </Button>
                            </div>
                            {#if passwordError}
                                <p id="password-error" role="alert" class="text-xs text-destructive">{passwordError}</p>
                            {/if}
                        </div>
                        <Button
                            type="submit"
                            disabled={loading}
                            aria-busy={loading}
                            class="h-auto min-h-13 w-full text-base font-semibold whitespace-normal shadow-lg shadow-primary/15"
                        >
                            {#if loading}<LoaderCircle class="animate-spin" aria-hidden="true" />{/if}
                            {$_("login")}
                        </Button>
                    </form>
                {/if}

                {#if authProviders.length}
                    {#if passwordEnabled}
                        <div class="my-5 flex items-center gap-4 text-xs text-muted-foreground">
                            <hr class="flex-1 border-border" />{$_("or")}<hr class="flex-1 border-border" />
                        </div>
                    {/if}
                    <div class="space-y-3" class:mt-9={!passwordEnabled}>
                        {#each authProviders as provider (provider.name)}
                            <Button
                                href={provider.url}
                                variant="outline"
                                class="h-auto min-h-13 w-full gap-3 whitespace-normal"
                                onclick={(event) => setProvider(event, provider)}
                            >
                                <img class="size-5 shrink-0" src={provider.img} alt="" />
                                <span class="wrap-anywhere">{$_("login-with-provider", { values: { provider: provider.displayName } })}</span>
                            </Button>
                        {/each}
                    </div>
                {/if}

                {#if passwordEnabled && PUBLIC_DISABLE_SIGNUP !== "true"}
                    <p class="mt-3 flex flex-wrap items-center justify-center gap-x-1 text-sm text-muted-foreground">
                        {$_("no-account")}
                        <a class="inline-flex min-h-11 items-center font-medium text-accent-foreground underline-offset-4 hover:underline" href="/register">{$_("login-signup")}</a>
                    </p>
                {/if}
            </div>
        </main>

        <footer class="flex flex-wrap items-center justify-between gap-x-4 py-3 text-xs text-muted-foreground [&_a]:inline-flex [&_a]:min-h-11 [&_a]:items-center [&_a]:underline-offset-4 [&_a:hover]:underline">
            <span>© {new Date().getFullYear()} VoyageTrack</span>
            <div class="flex flex-wrap gap-x-4">
                {#if pageData.instance?.privacy_url}<a href={pageData.instance.privacy_url}>{$_("privacy-policy")}</a>{/if}
                {#if pageData.instance?.terms_url}<a href={pageData.instance.terms_url}>{$_("terms-of-service")}</a>{/if}
                <a class="gap-1.5" href="/trails">{$_("publishing-plaza-title")}<ArrowRight class="size-3.5" aria-hidden="true" /></a>
            </div>
        </footer>
    </div>
</div>

<style>
    @media (width >= 64rem) {
        .login-scene {
            background:
                linear-gradient(to bottom, rgb(0 0 0 / 52%), transparent 23%, transparent 44%, rgb(0 0 0 / 65%)),
                url("/imgs/login-trail.webp") 55% 10% / cover black;
        }
    }
</style>
