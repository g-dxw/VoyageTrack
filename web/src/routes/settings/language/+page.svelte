<script lang="ts">
    import { _ } from "svelte-i18n";
    import { Language, type Settings } from "#lib/models/settings.ts";
    import { localePreferenceCookie } from "#lib/i18n/preference.ts";
    import { settings_update } from "#lib/stores/settings_store.ts";
    import { show_toast } from "#lib/stores/toast_store.svelte.ts";
    import * as Card from "#lib/components/ui/card/index.ts";
    import * as RadioGroup from "#lib/components/ui/radio-group/index.ts";
    import * as NativeSelect from "#lib/components/ui/native-select/index.ts";
    import LanguageOptions from "#lib/components/language_options.svelte";
    import { Label } from "#lib/components/ui/label/index.ts";
    import type { PageProps } from "./$types";

    let { data }: PageProps = $props();
    const units = [
        { value: "metric", example: "km · m · km/h" },
        { value: "imperial", example: "mi · ft · mph" },
    ];
    let saving = $state(false);
    let unit = $derived(data.settings?.unit ?? "metric");
    let language = $derived(data.settings?.language ?? Language.en);

    async function save(change: Pick<Settings, "language" | "unit">) {
        if (saving || !data.settings?.id) return;
        saving = true;
        try {
            await settings_update({ id: data.settings.id, ...change });
            if (change.language) {
                document.cookie = localePreferenceCookie(change.language, window.location.protocol === "https:");
                window.location.reload();
            }
        } catch {
            language = data.settings.language ?? Language.en;
            unit = data.settings.unit ?? "metric";
            show_toast({ type: "error", icon: "close", text: $_("error-saving-settings") });
        } finally {
            saving = false;
        }
    }
</script>

<Card.Root>
    <Card.Header>
        <h2 class="text-base font-semibold">
            <Label for="account-language" class="text-base font-semibold">{$_("language")}</Label>
        </h2>
        <Card.Description>{$_("personal-language-hint")}</Card.Description>
    </Card.Header>
    <Card.Content>
        <NativeSelect.Root
            id="account-language"
            name="account-language"
            class="w-full sm:max-w-xs"
            disabled={saving || !data.settings?.id}
            bind:value={language}
            onchange={(event) => save({ language: event.currentTarget.value as Language })}
        >
            <LanguageOptions />
        </NativeSelect.Root>
    </Card.Content>
</Card.Root>
<Card.Root>
    <Card.Header><h2 class="text-base font-semibold" id="units">{$_("units")}</h2></Card.Header>
    <Card.Content>
        <RadioGroup.Root
            name="unit"
            aria-labelledby="units"
            disabled={saving || !data.settings?.id}
            class="gap-3 sm:grid-cols-2"
            bind:value={unit}
            onValueChange={(value) => save({ unit: value as Settings["unit"] })}
        >
            {#each units as item (item.value)}
                <Label
                    for={item.value}
                    class="cursor-pointer gap-3 rounded-lg border border-border p-4 leading-5 has-[[aria-checked=true]]:border-primary has-[[aria-checked=true]]:bg-accent/50"
                >
                    <RadioGroup.Item id={item.value} value={item.value} />
                    <span>{$_(item.value)}<span class="block font-normal text-muted-foreground">{item.example}</span></span>
                </Label>
            {/each}
        </RadioGroup.Root>
    </Card.Content>
</Card.Root>
