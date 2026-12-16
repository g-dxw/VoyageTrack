<script lang="ts">
    import { plugin_oauth_callback } from "#lib/stores/plugin_instance_store.ts";
    import { Button } from "#lib/components/ui/button/index.ts";
    import { Alert } from "#lib/components/ui/alert/index.ts";
    import { goto } from "$app/navigation";
    import { page } from "$app/state";
    import { onMount } from "svelte";
    import { _ } from "svelte-i18n";

    let error = $state("");

    onMount(async () => {
        const code = page.url.searchParams.get("code") ?? "";
        const state = page.url.searchParams.get("state") ?? "";
        const providerError = page.url.searchParams.get("error");
        const instanceId = sessionStorage.getItem(`wanderer_plugin_oauth_${state}`) ?? "";
        sessionStorage.removeItem(`wanderer_plugin_oauth_${state}`);

        if (providerError) {
            error = providerError;
            return;
        }
        if (!code || !state || !instanceId) {
            error = $_("plugin-oauth-invalid-callback");
            return;
        }

        try {
            await plugin_oauth_callback({ instanceId, code, state });
            await goto("/admin/plugins", { replace: true });
        } catch {
            error = $_("error-starting-oauth");
        }
    });
</script>

<svelte:head>
    <title>{$_("workspace-plugins")} · VoyageTrack</title>
</svelte:head>

<div class="mx-auto max-w-md py-12">
    {#if error}
        <h1 class="text-xl font-semibold">{$_("plugin-status-error")}</h1>
        <Alert variant="destructive" class="my-4 wrap-anywhere">{error}</Alert>
        <Button href="/admin/plugins" variant="outline">{$_("workspace-plugins")}</Button>
    {:else}
        <h1 class="text-xl font-semibold">{$_("workspace-plugins")}</h1>
    {/if}
</div>
