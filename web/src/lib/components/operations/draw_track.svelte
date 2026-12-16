<script lang="ts">
    import { _ } from "svelte-i18n";
    import { Alert } from "#lib/components/ui/alert/index.ts";
    import { Input } from "#lib/components/ui/input/index.ts";
    import * as Dialog from "#lib/components/ui/dialog/index.ts";
    import { operationsErrorKey } from "#lib/util/operations_api.ts";
    import { RouteStage } from "./route_stage.svelte";
    import { routeFile } from "./route_geometry";
    import RouteTools from "./route_tools.svelte";
    import RouteCanvas from "./route_canvas.svelte";
    let { oncreate, oncancel }: { oncreate: (name: string, file: File) => Promise<void>; oncancel: () => void } = $props();
    const stage = new RouteStage();
    let name = $state("");
    let saving = $state(false);
    let error = $state("");
    async function create() {
        if (saving || !stage.valid) return;
        saving = true;
        try {
            await oncreate(name.trim() || $_("composer-new-drawing"), routeFile(stage.gpx));
        } catch (e) {
            error = operationsErrorKey(e);
        } finally {
            saving = false;
        }
    }
</script>

<Dialog.Root
    open
    onOpenChange={(open) => {
        if (!open && !saving) oncancel();
    }}
>
    <Dialog.Content class="sm:max-w-5xl" showCloseButton={!saving} onInteractOutside={(event) => event.preventDefault()}>
        <Dialog.Header>
            <Dialog.Title>{$_("draw-a-route")}</Dialog.Title>
            <Dialog.Description>{$_("personal-track-privacy")}</Dialog.Description>
        </Dialog.Header>
        <div class="grid min-w-0 gap-4 md:grid-cols-[20rem_minmax(0,1fr)]">
            <div class="order-2 min-w-0 space-y-4 md:order-1">
                <Input
                    disabled={saving}
                    aria-label={$_("operations-trail-name")}
                    placeholder={$_("operations-trail-name")}
                    maxlength={255}
                    bind:value={name}
                />
                <RouteTools {stage} disabled={saving} {oncancel} onapply={create} action={$_("personal-track-save")} />
                {#if error}<Alert variant="destructive">{$_(error)}</Alert>{/if}
            </div>
            <div
                class="order-1 h-[40svh] min-h-64 min-w-0 overflow-hidden rounded-lg border border-border md:order-2 md:h-[62vh]"
            >
                <RouteCanvas {stage} route={stage.route} disabled={saving} />
            </div>
        </div>
    </Dialog.Content>
</Dialog.Root>
