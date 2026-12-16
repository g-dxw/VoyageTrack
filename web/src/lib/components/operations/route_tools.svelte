<script lang="ts">
    import { _ } from "svelte-i18n";
    import Undo from "@lucide/svelte/icons/undo-2";
    import Redo from "@lucide/svelte/icons/redo-2";
    import Reverse from "@lucide/svelte/icons/arrow-right-left";
    import Scissors from "@lucide/svelte/icons/scissors";
    import Trash from "@lucide/svelte/icons/trash-2";
    import { Button } from "#lib/components/ui/button/index.ts";
    import { formatDistance } from "#lib/util/format_util.ts";
    import type { RouteStage } from "./route_stage.svelte";

    let {
        stage,
        disabled = false,
        onapply,
        oncancel,
        action,
    }: {
        stage: RouteStage;
        disabled?: boolean;
        onapply: () => void;
        oncancel: () => void;
        action: string;
    } = $props();
    let cutting = $state(false);
    let start = $state(0),
        end = $state(1000);
    const length = $derived(stage.route.length);
    const from = $derived((start * length) / 1000),
        to = $derived((end * length) / 1000);
</script>

<div data-testid="route-tools" class="space-y-3">
    <div class="flex items-center justify-between gap-2">
        <h2 class="font-semibold">{$_("edit-route")}</h2>
        <span class="text-sm tabular-nums text-muted-foreground">{formatDistance(length)}</span>
    </div>
    <div class="flex flex-wrap items-center gap-1.5">
        <Button
            size="icon"
            variant="outline"
            disabled={disabled || !stage.canUndo || cutting}
            onclick={() => stage.step(-1)}
            title={$_("undo")}
            aria-label={$_("undo")}
        >
            <Undo />
        </Button>
        <Button
            size="icon"
            variant="outline"
            disabled={disabled || !stage.canRedo || cutting}
            onclick={() => stage.step(1)}
            title={$_("redo")}
            aria-label={$_("redo")}
        >
            <Redo />
        </Button>
        <Button variant="outline" disabled={disabled || !stage.valid || cutting} onclick={() => stage.reverse()}>
            <Reverse />{$_("composer-reverse")}
        </Button>
        <Button
            variant={cutting ? "secondary" : "outline"}
            disabled={disabled || !stage.valid}
            onclick={() => {
                cutting = !cutting;
                start = 0;
                end = 1000;
            }}
        >
            <Scissors />{$_("crop")}
        </Button>
        <Button
            variant="ghost"
            size="icon"
            disabled={disabled || !stage.selected || cutting}
            onclick={() => stage.remove()}
            title={$_("composer-remove-vertex")}
            aria-label={$_("composer-remove-vertex")}
        >
            <Trash />
        </Button>
    </div>
    {#if cutting}
        <div class="space-y-3 rounded-lg border border-border p-3 text-sm">
            <label class="grid gap-1">
                {$_("composer-crop-start")} · {formatDistance(from)}<input
                    class="w-full accent-primary"
                    type="range"
                    min="0"
                    max={end - 1}
                    bind:value={start}
                />
            </label>
            <label class="grid gap-1">
                {$_("composer-crop-end")} · {formatDistance(to)}<input
                    class="w-full accent-primary"
                    type="range"
                    min={start + 1}
                    max="1000"
                    bind:value={end}
                />
            </label>
            <Button
                variant="outline"
                disabled={disabled || to <= from || (start === 0 && end === 1000)}
                onclick={() => {
                    stage.crop(from, to);
                    cutting = false;
                }}
            >
                {$_("composer-apply-crop")}
            </Button>
        </div>
    {:else}
        <p class="text-sm leading-relaxed text-muted-foreground">{$_("composer-draw-help")}</p>
    {/if}
    <div class="flex flex-wrap gap-2">
        <Button variant="outline" {disabled} onclick={oncancel}>{$_("cancel")}</Button>
        <Button disabled={disabled || !stage.valid || cutting} onclick={onapply}>{action}</Button>
    </div>
</div>
