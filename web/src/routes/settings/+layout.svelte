<script lang="ts">
    import { goto } from "$app/navigation";
    import { page } from "$app/state";
    import { _ } from "svelte-i18n";
    import { Label } from "#lib/components/ui/label/index.ts";
    import * as NativeSelect from "#lib/components/ui/native-select/index.ts";
    import { personalSettings } from "#lib/config/personal_navigation.ts";
    import type { LayoutProps } from "./$types";

    let { children }: LayoutProps = $props();
    const section = $derived(personalSettings.find((item) => item.href === page.url.pathname));
</script>

<svelte:head><title>{$_(section?.label ?? "personal-settings")} · {$_("user-center")} · VoyageTrack</title></svelte:head>

<div class="settings-content min-w-0 space-y-5">
    <div class="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-3 md:hidden">
        <Label for="settings-section">{$_("personal-settings")}</Label>
        <NativeSelect.Root
            id="settings-section"
            name="settings-section"
            class="w-full bg-card"
            value={page.url.pathname}
            onchange={(event) => goto(event.currentTarget.value)}
        >
            {#each personalSettings as item (item.href)}
                <NativeSelect.Option value={item.href}>{$_(item.label)}</NativeSelect.Option>
            {/each}
        </NativeSelect.Root>
    </div>
    <h1 class="text-3xl font-semibold tracking-tight max-md:sr-only">{$_(section?.label ?? "personal-settings")}</h1>
    {@render children()}
</div>
