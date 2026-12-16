<script lang="ts">
    import * as NativeSelect from "#lib/components/ui/native-select/index.ts";
    import { defaultLocale, SUPPORTED_LOCALES } from "#lib/i18n/locales.ts";
    import { localePreferenceCookie } from "#lib/i18n/preference.ts";
    import { show_toast } from "#lib/stores/toast_store.svelte.ts";
    import Languages from "@lucide/svelte/icons/languages";
    import { _, locale } from "svelte-i18n";
    import LanguageOptions from "./language_options.svelte";

    let switching = $state(false);

    async function changeLanguage(event: Event & { currentTarget: HTMLSelectElement }) {
        if (switching) return;

        const select = event.currentTarget;
        const language = select.value;
        if (!SUPPORTED_LOCALES.includes(language)) return;

        const previousLanguage = $locale ?? defaultLocale;
        switching = true;
        try {
            await locale.set(language);
            document.cookie = localePreferenceCookie(language, window.location.protocol === "https:");
        } catch {
            select.value = previousLanguage;
            show_toast({
                icon: "close",
                text: $_("error-loading-language"),
                type: "error",
            });
        } finally {
            switching = false;
        }
    }
</script>

<div class="relative inline-flex shrink-0 items-center">
    <NativeSelect.Root
        name="language"
        aria-label={$_("language")}
        aria-busy={switching}
        title={$_("language")}
        disabled={switching}
        value={$locale ?? defaultLocale}
        onchange={changeLanguage}
        class="[&>select]:cursor-pointer [&>select]:field-sizing-content min-[22.5rem]:[&>select]:pl-8"
    >
        <LanguageOptions />
    </NativeSelect.Root>
    <Languages class="pointer-events-none absolute left-2.5 size-4 text-muted-foreground max-[22.5rem]:hidden" aria-hidden="true" />
</div>
