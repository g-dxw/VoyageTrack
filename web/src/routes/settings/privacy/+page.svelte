<script lang="ts">
    import { _ } from "svelte-i18n";
    import Info from "@lucide/svelte/icons/info";
    import * as Card from "#lib/components/ui/card/index.ts";
    import * as RadioGroup from "#lib/components/ui/radio-group/index.ts";
    import { Label } from "#lib/components/ui/label/index.ts";
    import { Switch } from "#lib/components/ui/switch/index.ts";
    import { Alert } from "#lib/components/ui/alert/index.ts";
    import { show_toast } from "#lib/stores/toast_store.svelte.ts";
    import type { Settings } from "#lib/models/settings.ts";
    import { settings_update } from "#lib/stores/settings_store.ts";
    import type { PageProps } from "./$types";

    let { data }: PageProps = $props();
    type Privacy = NonNullable<Settings["privacy"]>;
    const sections = [
        { key: "account", title: "account-privacy" },
        { key: "trails", title: "personal-trail-privacy" },
        { key: "lists", title: "personal-list-privacy" },
    ] as const;
    let saving = $state(false);
    let privacy = $derived<Privacy>({
        account: data.settings?.privacy?.account ?? "public",
        trails: data.settings?.privacy?.trails ?? "private",
        lists: data.settings?.privacy?.lists ?? "private",
    });
    let consent = $derived(data.settings?.behavior?.allowAutoGeolocate ?? false);

    async function update(change: { privacy: Privacy } | { behavior: { allowAutoGeolocate: boolean } }) {
        if (!data.settings?.id || saving) return;
        const previous = { privacy, consent };
        if ("privacy" in change) privacy = change.privacy;
        else consent = change.behavior.allowAutoGeolocate;
        saving = true;
        try {
            await settings_update({ id: data.settings.id, ...change });
        } catch {
            privacy = previous.privacy;
            consent = previous.consent;
            show_toast({ type: "error", icon: "close", text: $_("error-saving-settings") });
        } finally {
            saving = false;
        }
    }
</script>

<Card.Root class="gap-0 py-0">
    <Card.Content class="divide-y divide-border" aria-busy={saving}>
        {#each sections as section (section.key)}
            <section class="space-y-3 py-5">
                <h2 class="text-base font-semibold" id={`privacy-${section.key}`}>{$_(section.title)}</h2>
                <RadioGroup.Root
                    name={section.key}
                    aria-labelledby={`privacy-${section.key}`}
                    class="gap-3 lg:grid-cols-2"
                    disabled={saving || !data.settings?.id}
                    bind:value={
                        () => privacy[section.key], (value) => update({ privacy: { ...privacy, [section.key]: value } })
                    }
                >
                    {#each ["public", "private"] as value}
                        {@const id = `${section.key}-${value}`}
                        <Label
                            for={id}
                            class="cursor-pointer items-start gap-3 rounded-lg border border-border p-3 leading-5 has-[[aria-checked=true]]:border-primary has-[[aria-checked=true]]:bg-accent/50"
                        >
                            <RadioGroup.Item {id} {value} class="mt-0.5" />
                            <span class="space-y-1">
                                <span class="block font-medium">
                                    {$_(value === "public" ? "public" : section.key === "account" ? "private" : "only-me")}
                                </span>
                                <span class="block font-normal text-muted-foreground">{$_(`settings-privacy-${id}`)}</span>
                            </span>
                        </Label>
                    {/each}
                </RadioGroup.Root>
            </section>
        {/each}
        {#if privacy.trails === "public" || privacy.lists === "public"}
            <div class="pb-4"><Alert><Info /><span>{$_("public-federation-hint")}</span></Alert></div>
        {/if}
    </Card.Content>
</Card.Root>
<Card.Root>
    <Card.Content class="flex items-center justify-between gap-4">
        <div class="space-y-2">
            <h2 class="text-base font-semibold">{$_("personal-location")}</h2>
            <Label class="cursor-pointer font-normal leading-5 text-muted-foreground" for="auto-geolocate">
                {$_("allow-auto-geolocate")}
            </Label>
        </div>
        <Switch
            id="auto-geolocate"
            name="auto-geolocate"
            disabled={saving || !data.settings?.id}
            bind:checked={() => consent, (value) => update({ behavior: { allowAutoGeolocate: value } })}
        />
    </Card.Content>
</Card.Root>
