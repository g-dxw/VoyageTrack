<script lang="ts">
    import Toggle from "#lib/components/base/toggle.svelte";
    import { Button } from "#lib/components/ui/button/index.ts";
    import * as Card from "#lib/components/ui/card/index.ts";
    import Info from "@lucide/svelte/icons/info";
    import Refresh from "@lucide/svelte/icons/refresh-cw";
    import Settings from "@lucide/svelte/icons/settings";
    import { _, locale } from "svelte-i18n";

    interface Props {
        onclick: () => void;
        oninfo: () => void;
        ontoggle: (value: boolean) => void;
        onsync?: () => void;
        syncDisabled?: boolean;
        active: boolean;
        toggleDisabled?: boolean;
        settingsDisabled?: boolean;
        img?: string;
        title: string;
        description?: string;
        lastSyncAt?: string;
        error?: string;
    }

    let {
        onclick,
        oninfo,
        ontoggle,
        onsync,
        syncDisabled = false,
        active = $bindable(),
        toggleDisabled = false,
        settingsDisabled = false,
        img,
        title,
        description = "",
        lastSyncAt = "",
        error = "",
    }: Props = $props();

    function formatLastSyncAt(value: string) {
        return new Date(value).toLocaleString($locale ?? undefined, {
            dateStyle: "short",
            timeStyle: "short",
        });
    }
</script>

<Card.Root class="gap-4 p-4 lg:flex-row lg:items-center lg:justify-between">
    <div class="flex min-w-0 items-start gap-4">
        {#if img}
            <img class="size-12 shrink-0 object-contain sm:w-20" src={img} alt={$_("plugin-logo")} />
        {:else}
            <div
                class="flex size-12 shrink-0 items-center justify-center rounded-lg bg-muted font-semibold sm:w-20"
                aria-hidden="true"
            >
                {title.slice(0, 2).toUpperCase()}
            </div>
        {/if}
        <div class="min-w-0">
            <h3 class="truncate text-base font-semibold">{title}</h3>
            {#if description}
                <p class="line-clamp-2 wrap-anywhere text-sm text-muted-foreground">{description}</p>
            {/if}
        </div>
    </div>
    <div class="flex shrink-0 flex-col gap-2 lg:items-start">
        <div class="flex flex-wrap items-center gap-2 lg:justify-end">
            <Button
                variant="ghost"
                size="icon-lg"
                onclick={oninfo}
                title={$_("plugin-info-title", { values: { plugin: title } })}
                aria-label={$_("plugin-info-title", { values: { plugin: title } })}
            >
                <Info />
            </Button>
            {#if onsync}
                <Button
                    variant="ghost"
                    size="icon-lg"
                    onclick={onsync}
                    disabled={syncDisabled}
                    title={$_("plugin-sync-now")}
                    aria-label={$_("plugin-sync-now")}
                >
                    <Refresh class={syncDisabled ? "motion-safe:animate-spin" : ""} />
                </Button>
            {/if}
            <Button variant="outline" {onclick} disabled={settingsDisabled}><Settings />{$_("settings")}</Button>
            <div class="plugin-card-toggle ml-auto lg:ml-2">
                <Toggle ariaLabel={title} bind:value={active} onchange={ontoggle} disabled={toggleDisabled} />
            </div>
        </div>
        {#if lastSyncAt || error}
            <div class="max-w-56 text-xs text-muted-foreground">
                {#if lastSyncAt}
                    <span
                        class="inline-flex min-w-0 items-center gap-2"
                        title={`${$_("last-sync")}: ${formatLastSyncAt(lastSyncAt)}`}
                    >
                        <i class="fa fa-clock shrink-0 text-[0.8rem]" aria-hidden="true"></i>
                        <span class="truncate">{formatLastSyncAt(lastSyncAt)}</span>
                    </span>
                {/if}
                {#if error}
                    <p class="mt-1 flex items-start gap-2 text-destructive">
                        <i class="fa fa-triangle-exclamation shrink-0 text-[0.8rem]" aria-hidden="true"></i>
                        <span>{error}</span>
                    </p>
                {/if}
            </div>
        {/if}
    </div>
</Card.Root>
