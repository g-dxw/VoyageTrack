<script lang="ts">
    import ConfirmModal from "#lib/components/confirm_modal.svelte";
    import PluginCard from "#lib/components/settings/plugins/plugin_card.svelte";
    import PluginInfoModal from "#lib/components/settings/plugins/plugin_info_modal.svelte";
    import PluginInstanceSettingsModal from "#lib/components/settings/plugins/plugin_instance_settings_modal.svelte";
    import * as Card from "#lib/components/ui/card/index.ts";
    import * as Empty from "#lib/components/ui/empty/index.ts";
    import { Button } from "#lib/components/ui/button/index.ts";
    import BookOpen from "@lucide/svelte/icons/book-open";
    import Plug from "@lucide/svelte/icons/plug-2";
    import type { Category } from "#lib/models/category.ts";
    import type { PluginInstance } from "#lib/models/plugin_instance.ts";
    import type { PluginProvider } from "#lib/models/plugin_provider.ts";
    import type { Subcategory } from "#lib/models/subcategory.ts";
    import {
        plugin_category_remap_apply,
        plugin_category_remap_preview,
        plugin_instances_create,
        plugin_instances_index,
        pluginInstances,
        plugin_instances_update,
        plugin_sync,
    } from "#lib/stores/plugin_instance_store.ts";
    import { show_toast } from "#lib/stores/toast_store.svelte.ts";
    import {
        pluginDescription as localizedPluginDescription,
        pluginInformation as localizedPluginInformation,
        pluginTitle as localizedPluginTitle,
    } from "#lib/util/plugin_i18n.ts";
    import {
        pluginSetupErrorKey,
        translatePluginError,
    } from "#lib/util/plugin_error_i18n.ts";
    import { onMount, tick, untrack } from "svelte";
    import { _, locale } from "svelte-i18n";
    import { theme } from "#lib/stores/theme_store.ts";
    import { APIError } from "#lib/util/api_util.ts";

    let { data } = $props();
    const allowDirectImports = $derived(data.allowDirectImports === true);

    let instances: PluginInstance[] = $state(
        untrack(() => data.pluginInstances ?? []),
    );
    let plugins: PluginProvider[] = $state(
        untrack(() => data.pluginProviders ?? []),
    );
    let categories: Category[] = $state(untrack(() => data.categories ?? []));
    let subcategories: Subcategory[] = $state(untrack(() => data.subcategories ?? []));

    let pluginSettingsModal: PluginInstanceSettingsModal | undefined = $state();
    let pluginInfoModal: PluginInfoModal | undefined = $state();
    let categoryRemapConfirmModal: ConfirmModal | undefined = $state();
    let selectedPlugin: PluginProvider | undefined = $state();
    let infoPlugin: PluginProvider | undefined = $state();
    let pendingCategoryRemap:
        | {
              instanceId: string;
              pluginTitle: string;
              count: number;
              backfilledSinceMapping: number;
              backfilledOnly: boolean;
              beforeSave?: boolean;
              onresolve?: (confirmed: boolean) => void;
          }
        | undefined = $state();
    let currentTheme: "dark" | "light" = $state("light");
    const applyRemapAfterSave = new Set<string>();
    const suppressRemapPromptAfterSave = new Set<string>();
    let pluginGroups = $derived.by(() => {
        const groups: { type: PluginProvider["type"]; plugins: PluginProvider[] }[] = [];
        for (const plugin of plugins) {
            let group = groups.find((candidate) => candidate.type === plugin.type);
            if (!group) {
                group = { type: plugin.type, plugins: [] };
                groups.push(group);
            }
            group.plugins.push(plugin);
        }
        return groups;
    });

    onMount(() => {
        currentTheme = document.documentElement.classList.contains("dark") ? "dark" : "light";
        if (allowDirectImports) queueMicrotask(() => void maybePromptBackfilledCategoryRemap());
        const unsubscribe = theme.subscribe((value) => {
            currentTheme = value;
        });
        let refreshing = false;
        const refreshAbort = new AbortController();
        const refresh = setInterval(async () => {
            if (refreshing || !instances.some(syncInProgress)) return;
            refreshing = true;
            try {
                const beforeRefresh = instances;
                const refreshed = await plugin_instances_index((url, options) =>
                    fetch(url, { ...options, signal: refreshAbort.signal }),
                );
                // Keep a newer toggle or settings save in both stores.
                if (instances === beforeRefresh) instances = refreshed;
                else pluginInstances.set(instances);
            } catch {
                // A temporary read failure can wait for the next poll.
            } finally {
                refreshing = false;
            }
        }, 3000);
        return () => {
            unsubscribe();
            clearInterval(refresh);
            refreshAbort.abort();
        };
    });

    async function savePluginInstance(instance: Partial<PluginInstance>) {
        let saved: PluginInstance;
        try {
            if (instance.id) {
                saved = await plugin_instances_update(
                    instance as PluginInstance,
                );
            } else {
                saved = await plugin_instances_create(instance);
            }

            instances = replaceInstance(saved);

            show_toast({
                text: $_("settings-saved"),
                icon: "check",
                type: "success",
            });
        } catch (e) {
            show_toast({
                text: $_("error-setting-up-plugin", {
                    values: { provider: instance.plugin_id },
                }),
                icon: "close",
                type: "error",
            });
            throw e;
        }

        if (saved.id && applyRemapAfterSave.has(saved.id)) {
            applyRemapAfterSave.delete(saved.id);
            try {
                await applyCategoryRemap(saved.id);
            } catch (e) {
                show_toast({
                    text: $_("plugin-category-remap-error"),
                    icon: "close",
                    type: "error",
                });
            }
        } else if (saved.id && suppressRemapPromptAfterSave.has(saved.id)) {
            suppressRemapPromptAfterSave.delete(saved.id);
        }
        return saved;
    }

    // Update responses carry no busy flag, so keep the one the list reported.
    function replaceInstance(saved: PluginInstance) {
        const busy = instances.find((existing) => existing.id == saved.id)?.busy;
        return [...instances.filter((existing) => existing.id != saved.id), { ...saved, busy }];
    }

    async function onPluginToggle(
        plugin: PluginProvider,
        instance: PluginInstance | undefined,
        value: boolean,
    ) {
        if (!instance) {
            return;
        }
        if (value && pluginRequiresConnection(plugin, instance)) {
            show_toast({
                text: $_("plugin-connect-before-enabling"),
                icon: "close",
                type: "error",
            });
            return;
        }

        try {
            const saved = await plugin_instances_update({
                ...instance,
                enabled: value,
                status: plugin.auth.type === "oauth2" || value ? "configured" : "disabled",
            });
            instances = replaceInstance(saved);
            if (value && allowDirectImports) {
                await maybePromptCategoryRemap(saved, plugin);
            }
            if (value && allowDirectImports && pluginCanSync(plugin)) {
                // The first sync would otherwise wait for the nightly schedule.
                void syncPlugin(plugin, saved, { quiet: true });
            }
        } catch (e) {
            show_toast({
                text: $_("error-setting-up-plugin", { values: { provider: pluginTitle(plugin) } }),
                icon: "close",
                type: "error",
            });
            return;
        }

        show_toast({
            text: pluginTitle(plugin) + " " + $_(`plugin-${value ? "enabled" : "disabled"}`),
            icon: "check",
            type: "success",
        });
    }

    async function maybePromptCategoryRemap(
        instance: PluginInstance,
        plugin: PluginProvider | undefined,
        options: { backfilledOnly?: boolean } = {},
    ) {
        if (!instance.id || !plugin) {
            return;
        }
        try {
            const preview = await plugin_category_remap_preview(instance.id);
            const backfilledSinceMapping = preview.backfilledSinceMapping ?? 0;
            if (preview.count <= 0 || (options.backfilledOnly && backfilledSinceMapping <= 0)) {
                return;
            }
            pendingCategoryRemap = {
                instanceId: instance.id,
                pluginTitle: pluginTitle(plugin),
                count: preview.count,
                backfilledSinceMapping,
                backfilledOnly: options.backfilledOnly ?? false,
            };
            await tick();
            categoryRemapConfirmModal?.openModal();
        } catch (e) {
            show_toast({
                text: $_("plugin-category-remap-preview-error"),
                icon: "close",
                type: "error",
            });
        }
    }

    async function applyCategoryRemap(instanceId: string) {
        const result = await plugin_category_remap_apply(instanceId);
        show_toast({
            text: $_("plugin-category-remap-success", {
                values: { count: result.remapped ?? 0 },
            }),
            icon: "check",
            type: "success",
        });
    }

    async function confirmCategoryRemap() {
        if (!pendingCategoryRemap) {
            return;
        }
        if (pendingCategoryRemap.beforeSave) {
            if (pendingCategoryRemap.count > 0) {
                applyRemapAfterSave.add(pendingCategoryRemap.instanceId);
            } else {
                suppressRemapPromptAfterSave.add(pendingCategoryRemap.instanceId);
            }
            pendingCategoryRemap.onresolve?.(true);
            pendingCategoryRemap = undefined;
            return;
        }
        try {
            await applyCategoryRemap(pendingCategoryRemap.instanceId);
        } catch (e) {
            show_toast({
                text: $_("plugin-category-remap-error"),
                icon: "close",
                type: "error",
            });
        } finally {
            pendingCategoryRemap = undefined;
        }
    }

    function continueWithoutCategoryRemap() {
        if (!pendingCategoryRemap?.beforeSave) {
            return;
        }
        suppressRemapPromptAfterSave.add(pendingCategoryRemap.instanceId);
        pendingCategoryRemap.onresolve?.(true);
        pendingCategoryRemap = undefined;
    }

    async function dismissCategoryRemap() {
        if (!pendingCategoryRemap) {
            return;
        }
        if (pendingCategoryRemap.beforeSave) {
            pendingCategoryRemap.onresolve?.(false);
            pendingCategoryRemap = undefined;
            return;
        }
        const instance = instances.find(
            (candidate) => candidate.id === pendingCategoryRemap?.instanceId,
        );
        if (!instance || !pendingCategoryRemap.backfilledOnly) {
            pendingCategoryRemap = undefined;
            return;
        }

        try {
            const saved = await plugin_instances_update({
                ...instance,
                config: {
                    ...(instance.config ?? {}),
                    host: {
                        ...((instance.config?.host as Record<string, unknown> | undefined) ?? {}),
                        categoryRemapDismissedAt: new Date().toISOString(),
                    },
                },
            });
            instances = replaceInstance(saved);
        } catch (e) {
            show_toast({
                text: $_("plugin-category-remap-dismiss-error"),
                icon: "close",
                type: "error",
            });
        } finally {
            pendingCategoryRemap = undefined;
        }
    }

    function instanceForPlugin(plugin: PluginProvider) {
        return instances.find((instance) => instance.plugin_id == plugin.id);
    }

    function pluginForInstance(instance: PluginInstance) {
        return plugins.find((plugin) => plugin.id === instance.plugin_id) ?? selectedPlugin;
    }

    async function maybePromptBackfilledCategoryRemap() {
        for (const instance of instances) {
            if (pendingCategoryRemap) {
                return;
            }
            const hostConfig = (instance.config?.host as Record<string, unknown> | undefined) ?? {};
            const mappingUpdatedAt = typeof hostConfig.categoryMappingUpdatedAt === "string"
                ? Date.parse(hostConfig.categoryMappingUpdatedAt)
                : 0;
            const dismissedAt = typeof hostConfig.categoryRemapDismissedAt === "string"
                ? Date.parse(hostConfig.categoryRemapDismissedAt)
                : 0;
            if (dismissedAt > mappingUpdatedAt) {
                continue;
            }
            const plugin = pluginForInstance(instance);
            if (!plugin || plugin.status !== "available") {
                continue;
            }
            await maybePromptCategoryRemap(instance, plugin, { backfilledOnly: true });
        }
    }

    async function confirmCategoryMappingSave(candidate: Partial<PluginInstance>) {
        if (!candidate.id) {
            return true;
        }
        const plugin = plugins.find((item) => item.id === candidate.plugin_id) ?? selectedPlugin;
        if (!plugin) {
            return true;
        }

        try {
            const preview = await plugin_category_remap_preview(candidate.id, candidate.config);

            let resolvePrompt: (confirmed: boolean) => void = () => {};
            const result = new Promise<boolean>((resolve) => {
                resolvePrompt = resolve;
            });
            pendingCategoryRemap = {
                instanceId: candidate.id,
                pluginTitle: pluginTitle(plugin),
                count: preview.count,
                backfilledSinceMapping: 0,
                backfilledOnly: false,
                beforeSave: true,
                onresolve: resolvePrompt,
            };
            await tick();
            categoryRemapConfirmModal?.openModal();
            return await result;
        } catch (e) {
            show_toast({
                text: $_("plugin-category-remap-preview-error"),
                icon: "close",
                type: "error",
            });
            return false;
        }
    }

    function categoryRemapConfirmText() {
        if (!pendingCategoryRemap) {
            return "";
        }

        if (pendingCategoryRemap.backfilledOnly) {
            return $_("plugin-category-remap-backfilled-confirm", {
                values: {
                    count: pendingCategoryRemap.count,
                },
            });
        }

        if (pendingCategoryRemap.beforeSave && pendingCategoryRemap.count <= 0) {
            return $_("plugin-category-remap-confirm-unspecified");
        }

        const confirmText = $_("plugin-category-remap-confirm", {
            values: {
                count: pendingCategoryRemap.count,
            },
        });
        if (pendingCategoryRemap.backfilledSinceMapping <= 0) {
            return confirmText;
        }
        return `${confirmText} ${$_("plugin-category-remap-sync-hint")}`;
    }

    function categoryRemapAction() {
        if (pendingCategoryRemap?.beforeSave && pendingCategoryRemap.count <= 0) {
            return "save";
        }
        return "plugin-category-remap-action";
    }

    function categoryRemapAlternative() {
        if (!pendingCategoryRemap?.beforeSave || pendingCategoryRemap.count <= 0) {
            return undefined;
        }
        return "plugin-category-remap-continue-without-remap";
    }

    async function openPluginSettings(plugin: PluginProvider) {
        selectedPlugin = plugin;
        await tick();
        pluginSettingsModal?.openModal();
    }

    async function openPluginInfo(plugin: PluginProvider) {
        infoPlugin = plugin;
        await tick();
        pluginInfoModal?.openModal();
    }

    function pluginLogo(plugin: PluginProvider) {
        if (currentTheme === "dark" && plugin.iconDark) {
            return plugin.iconDark;
        }
        return plugin.icon || undefined;
    }

    function pluginTitle(plugin: PluginProvider) {
        return localizedPluginTitle(plugin, $locale);
    }

    function pluginDescription(plugin: PluginProvider) {
        return localizedPluginDescription(plugin, $locale);
    }

    function pluginInformation(plugin: PluginProvider) {
        return localizedPluginInformation(plugin, $locale);
    }

    function pluginTypeTitle(type: PluginProvider["type"]) {
        return $_(`plugin-type-${type}`);
    }

    function pluginSetupError(plugin: PluginProvider) {
        if (plugin.status !== "error") {
            return "";
        }
        return plugin.error || $_(pluginSetupErrorKey(plugin.setupErrorCode));
    }

    function pluginCardError(
        plugin: PluginProvider,
        instance: PluginInstance | undefined,
    ) {
        if (plugin.status !== "available") {
            return plugin.status === "error" || plugin.error ? $_("plugin-setup-error") : "";
        }
        if (!instance?.last_error) {
            return "";
        }
        const code = instance.last_error.code?.trim();
        if (code === "operations_legacy_write_disabled") return $_("workspace-plugin-import-disabled");
        if (code === "sync_incomplete" && (!instance.enabled || syncInProgress(instance))) {
            return "";
        }
        if (code === "auth_failed" && plugin.auth.type === "oauth2") {
            return $_("plugin-error-reconnect-required");
        }
        if (!code && !instance.last_error.message?.trim()) {
            return "";
        }
        // The card displays this text; use translations, not raw diagnostics.
        return translatePluginError(code);
    }

    function syncInProgress(instance: PluginInstance | undefined) {
        return instance?.busy || instance?.status === "syncing";
    }

    function pluginCanSync(plugin: PluginProvider) {
        const capabilities = plugin.capabilities ?? [];
        return capabilities.includes("list_routes.v1") || capabilities.includes("list_activities.v1");
    }

    async function syncPlugin(
        plugin: PluginProvider,
        instance: PluginInstance,
        options: { quiet?: boolean } = {},
    ) {
        if (!instance.id) {
            return;
        }
        const values = { plugin: pluginTitle(plugin) };
        try {
            await plugin_sync(instance.id);
            instances = instances.map((item) => item.id === instance.id ? { ...item, busy: true } : item);
            show_toast({
                text: $_("plugin-sync-started", { values }),
                icon: "check",
                type: "success",
            });
        } catch (e) {
            const status = e instanceof APIError ? e.status : undefined;
            if (status === 409) {
                instances = instances.map((item) => item.id === instance.id ? { ...item, busy: true } : item);
            }
            // Switching a plugin on asked for no sync: when it cannot start now
            // (turned off, already running or too soon), the schedule syncs it.
            if (options.quiet && (status === 403 || status === 409 || status === 429)) {
                return;
            }
            let text = $_("plugin-sync-error", { values });
            if (status === 403) {
                text = $_("plugin-sync-off", { values });
            } else if (status === 429) {
                const minutes = Math.max(1, Math.ceil(((e as APIError).detail?.retryAfter ?? 60) / 60));
                text = $_("plugin-sync-too-soon", { values: { ...values, minutes } });
            } else if (status === 409) {
                text = $_("plugin-sync-running", { values });
            }
            show_toast({ text, icon: "close", type: "error" });
        }
    }

    function pluginRequiresConnection(
        plugin: PluginProvider,
        instance: PluginInstance | undefined,
    ) {
        return plugin.auth.type === "oauth2" && instance?.status !== "configured" && instance?.status !== "syncing";
    }

    function pluginSettingsModalKey(plugin: PluginProvider) {
        const instance = instanceForPlugin(plugin);
        return `${plugin.id}:${instance?.id ?? "new"}:${JSON.stringify(instance?.config ?? {})}`;
    }

</script>

<svelte:head><title>{$_("workspace-plugins")} · VoyageTrack</title></svelte:head>

<header class="space-y-2">
    <h1 class="text-3xl font-semibold tracking-tight">{$_("workspace-plugins")}</h1>
    <p class="text-sm text-muted-foreground">{$_("workspace-plugins-description")}</p>
</header>

{#if pluginGroups.length === 0}
    <Card.Root>
        <Empty.Root class="py-12">
            <Empty.Header>
                <Empty.Media variant="icon" class="size-11 bg-accent text-accent-foreground"><Plug class="size-5" /></Empty.Media>
                <Empty.Title class="text-base">{$_("plugins-empty-title")}</Empty.Title>
                <Empty.Description>{$_("plugins-empty-description")}</Empty.Description>
            </Empty.Header>
            <Button variant="outline" href="https://wanderer.to/run/installation/plugins" target="_blank" rel="noreferrer">
                <BookOpen />{$_("plugins-empty-docs-link")}
            </Button>
        </Empty.Root>
    </Card.Root>
{:else}
    <div class="space-y-6">
        {#each pluginGroups as group (group.type)}
        <section>
            <div class="mb-3 space-y-2">
                <h2 class="text-xl font-semibold">{pluginTypeTitle(group.type)}</h2>
                {#if !allowDirectImports && group.plugins.some(pluginCanSync)}
                    <p class="text-sm text-muted-foreground">{$_("workspace-plugin-import-disabled")}</p>
                {/if}
            </div>
            <div class="space-y-3">
                {#each group.plugins as plugin (plugin.id)}
                    {@const instance = instanceForPlugin(plugin)}
                    {@const settingsDisabled = plugin.status != "available"}
                    {@const importOnly = pluginCanSync(plugin) && !plugin.capabilities?.includes("prepare_trail_send.v1")}
                    <PluginCard
                        img={pluginLogo(plugin)}
                        title={pluginTitle(plugin)}
                        description={pluginDescription(plugin)}
                        {settingsDisabled}
                        toggleDisabled={!instance || settingsDisabled || (!instance.enabled &&
                            (pluginRequiresConnection(plugin, instance) || (importOnly && !allowDirectImports)))}
                        active={instance?.enabled ?? false}
                        lastSyncAt={instance?.last_sync_at}
                        error={pluginCardError(plugin, instance)}
                        oninfo={() => openPluginInfo(plugin)}
                        onclick={() => openPluginSettings(plugin)}
                        ontoggle={(value) => onPluginToggle(plugin, instance, value)}
                        syncDisabled={syncInProgress(instance)}
                        onsync={allowDirectImports && instance?.enabled && !settingsDisabled && pluginCanSync(plugin)
                            ? () => syncPlugin(plugin, instance)
                            : undefined}
                    ></PluginCard>
                {/each}
            </div>
        </section>
        {/each}
    </div>
{/if}

{#if infoPlugin}
    {#key infoPlugin.id}
        <PluginInfoModal
            bind:this={pluginInfoModal}
            pluginId={infoPlugin.id}
            title={pluginTitle(infoPlugin)}
            information={pluginInformation(infoPlugin)}
            version={infoPlugin.version}
            homepageUrl={infoPlugin.homepageUrl}
            donationUrl={infoPlugin.donationUrl}
            img={pluginLogo(infoPlugin)}
            status={infoPlugin.status}
            error={pluginSetupError(infoPlugin)}
        ></PluginInfoModal>
    {/key}
{/if}

{#if pendingCategoryRemap}
    <ConfirmModal
        bind:this={categoryRemapConfirmModal}
        id="plugin-category-remap-confirm"
        title={$_("plugin-category-remap-title")}
        text={categoryRemapConfirmText()}
        action={categoryRemapAction()}
        deny={pendingCategoryRemap.backfilledOnly
            ? "plugin-category-remap-ignore"
            : pendingCategoryRemap.beforeSave
              ? "plugin-category-remap-back-to-settings"
              : "cancel"}
        alternative={categoryRemapAlternative()}
        onconfirm={confirmCategoryRemap}
        oncancel={dismissCategoryRemap}
        onalternative={continueWithoutCategoryRemap}
    ></ConfirmModal>
{/if}

{#if selectedPlugin}
    {#key pluginSettingsModalKey(selectedPlugin)}
        <PluginInstanceSettingsModal
            bind:this={pluginSettingsModal}
            {allowDirectImports}
            plugin={selectedPlugin}
            instance={instanceForPlugin(selectedPlugin)}
            categories={categories}
            subcategories={subcategories}
            onbeforecategorymappingsave={allowDirectImports ? confirmCategoryMappingSave : undefined}
            onsave={savePluginInstance}
        ></PluginInstanceSettingsModal>
    {/key}
{/if}
