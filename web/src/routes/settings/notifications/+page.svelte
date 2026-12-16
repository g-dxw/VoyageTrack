<script lang="ts">
    import { _ } from "svelte-i18n";
    import * as Card from "#lib/components/ui/card/index.ts";
    import * as Table from "#lib/components/ui/table/index.ts";
    import { Switch } from "#lib/components/ui/switch/index.ts";
    import { NotificationType } from "#lib/models/notification.ts";
    import type { Settings } from "#lib/models/settings.ts";
    import { settings_update } from "#lib/stores/settings_store.ts";
    import { show_toast } from "#lib/stores/toast_store.svelte.ts";
    import type { PageProps } from "./$types";

    let { data }: PageProps = $props();
    const types = [
        NotificationType.trailComment,
        NotificationType.newFollower,
        NotificationType.trailShare,
        NotificationType.trailLike,
        NotificationType.listShare,
        NotificationType.summitLogCreate,
        NotificationType.trailMention,
        NotificationType.commentMention,
        NotificationType.summitLogMention,
    ];
    const channels = [
        { key: "web", label: "notification-web" },
        { key: "email", label: "email" },
    ] as const;
    let saving = $state(false);
    let notifications = $derived.by(() => {
        const values = {} as NonNullable<Settings["notifications"]>;
        for (const key of types) {
            const saved = data.settings?.notifications?.[key];
            values[key] = { web: saved?.web ?? true, email: saved?.email ?? true };
        }
        return values;
    });

    async function update(key: NotificationType, channel: "web" | "email", checked: boolean) {
        if (saving || !data.settings?.id) return;
        const previous = notifications;
        notifications = { ...notifications, [key]: { ...notifications[key], [channel]: checked } };
        saving = true;
        try {
            await settings_update({ id: data.settings.id, notifications });
        } catch {
            notifications = previous;
            show_toast({ type: "error", icon: "close", text: $_("error-saving-settings") });
        } finally {
            saving = false;
        }
    }
</script>

<Card.Root class="gap-0 py-0">
    <Table.Root aria-busy={saving}>
        <Table.Header class="bg-muted/50">
            <Table.Row>
                <Table.Head scope="col" class="h-12 pl-4">
                    <h2 class="font-semibold">{$_("personal-notification-type")}</h2>
                </Table.Head>
                {#each channels as channel}
                    <Table.Head scope="col" class="w-16 text-center sm:w-32">{$_(channel.label)}</Table.Head>
                {/each}
            </Table.Row>
        </Table.Header>
        <Table.Body>
            {#each types as key (key)}
                {@const label = $_(`settings-notification-${key.replaceAll("_", "-")}`)}
                <Table.Row>
                    <Table.Head scope="row" class="h-14 whitespace-normal py-3 pl-4 font-normal">{label}</Table.Head>
                    {#each channels as channel}
                        <Table.Cell class="text-center">
                            <Switch
                                aria-label={`${label} · ${$_(channel.label)}`}
                                disabled={saving || !data.settings?.id}
                                bind:checked={
                                    () => notifications[key][channel.key], (value) => update(key, channel.key, value)
                                }
                            />
                        </Table.Cell>
                    {/each}
                </Table.Row>
            {/each}
        </Table.Body>
    </Table.Root>
</Card.Root>
