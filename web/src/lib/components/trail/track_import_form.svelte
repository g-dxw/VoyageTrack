<script lang="ts">
    import { onDestroy } from "svelte";
    import { _ } from "svelte-i18n";
    import FileUp from "@lucide/svelte/icons/file-up";
    import Link from "@lucide/svelte/icons/link";
    import { Alert } from "#lib/components/ui/alert/index.ts";
    import { Button } from "#lib/components/ui/button/index.ts";
    import { Input } from "#lib/components/ui/input/index.ts";
    import { Label } from "#lib/components/ui/label/index.ts";
    import { Textarea } from "#lib/components/ui/textarea/index.ts";
    import { buluErrorKey, fetch2buluFile } from "#lib/util/2bulu-client.ts";
    import { operationsErrorKey } from "#lib/util/operations_api.ts";

    let { busy = $bindable(false), allowEmpty = false, retry = false, onimport, oncancel }: {
        busy?: boolean;
        allowEmpty?: boolean;
        retry?: boolean;
        onimport: (name: string, file: File | null) => Promise<void>;
        oncancel?: () => void;
    } = $props();
    const uid = $props.id();
    let source = $state<"file" | "link">("file");
    let name = $state("");
    let file = $state<File | null>(null);
    let link = $state("");
    let errorKey = $state("");
    let fetching = $state<AbortController | null>(null);
    let cached: { input: string; file: File } | undefined;
    const empty = $derived(source === "file" ? !file : !link.trim());
    const canCreateBlank = $derived(allowEmpty && !retry && source === "file");
    const submitLabel = $derived(!allowEmpty ? "personal-track-save" : retry ? "operations-retry-upload"
        : empty && canCreateBlank ? "operations-create-empty-draft" : "operations-import-and-edit");
    onDestroy(() => fetching?.abort());

    function selectSource(next: "file" | "link") {
        if (source === next || busy) return;
        source = next;
        file = null;
        errorKey = "";
    }

    async function submit(event: SubmitEvent) {
        event.preventDefault();
        if (busy || (empty && !canCreateBlank)) return;
        errorKey = "";
        busy = true;
        try {
            let selected = file;
            if (source === "link") {
                const input = link.trim();
                const controller = new AbortController();
                fetching = controller;
                try {
                    // A failed save should not require another trip to the provider.
                    selected = cached?.input === input ? cached.file : await fetch2buluFile(input, controller.signal);
                    if (controller.signal.aborted) return;
                    cached = { input, file: selected };
                } catch (cause) {
                    if (!controller.signal.aborted) errorKey = buluErrorKey(cause);
                    return;
                } finally {
                    fetching = null;
                }
            }
            if (selected && !/\.(gpx|fit|tcx|kml|kmz)$/i.test(selected.name)) {
                errorKey = "operations-track-type-error";
                return;
            }
            if (selected && selected.size > 20 * 1024 * 1024) {
                errorKey = "operations-track-size-error";
                return;
            }
            const fallback = selected?.name.replace(/\.[^.]+$/, "").trim().slice(0, 240);
            await onimport(name.trim() || fallback || $_("operations-untitled-trail"), selected);
        } catch (cause) {
            errorKey = operationsErrorKey(cause);
        } finally {
            busy = false;
        }
    }
</script>

<form class="min-w-0 space-y-4" onsubmit={submit} aria-busy={busy}>
    <fieldset disabled={busy} class="min-w-0 space-y-4">
        <div class="grid grid-cols-2 gap-1 rounded-xl bg-muted p-1">
            <Button variant={source === "file" ? "outline" : "ghost"} aria-pressed={source === "file"} onclick={() => selectSource("file")}>
                <FileUp />{$_("track-source-file")}
            </Button>
            <Button variant={source === "link" ? "outline" : "ghost"} aria-pressed={source === "link"} onclick={() => selectSource("link")}>
                <Link />{$_("track-source-link")}
            </Button>
        </div>
        {#if source === "file"}
            <div class="min-w-0 space-y-2">
                <Label for={`${uid}-file`}>{$_(allowEmpty ? "operations-track-file" : "operations-upload-track")}</Label>
                <Input id={`${uid}-file`} type="file" accept=".gpx,.fit,.tcx,.kml,.kmz" class="h-auto py-3"
                    onchange={(event) => { file = event.currentTarget.files?.[0] ?? null; errorKey = ""; }} />
                <p class="text-sm text-muted-foreground">{$_("operations-track-formats")}</p>
            </div>
        {:else}
            <div class="min-w-0 space-y-2">
                <Label for={`${uid}-link`}>{$_("bulu-link-label")}</Label>
                <Textarea id={`${uid}-link`} bind:value={link} rows={3} maxlength={8192} spellcheck={false}
                    placeholder={$_("bulu-link-placeholder")} oninput={() => errorKey = ""} />
                <p class="text-sm text-muted-foreground">{$_("bulu-link-help")}</p>
            </div>
        {/if}
        <div class="min-w-0 space-y-2">
            <Label for={`${uid}-name`}>{$_("operations-trail-name")}</Label>
            <Input id={`${uid}-name`} bind:value={name} maxlength={240}
                placeholder={file?.name.replace(/\.[^.]+$/, "") || $_("track-name-auto")} />
        </div>
    </fieldset>
    {#if errorKey}<Alert variant="destructive">{$_(errorKey)}</Alert>{/if}
    <div class="flex flex-wrap items-center gap-2" class:justify-end={!!oncancel}>
        {#if fetching}<Button variant="outline" onclick={() => fetching?.abort()}>{$_("cancel")}</Button>
        {:else if oncancel}<Button variant="outline" disabled={busy} onclick={oncancel}>{$_("cancel")}</Button>{/if}
        <Button type="submit" disabled={busy || (empty && !canCreateBlank)}>
            {fetching ? $_("bulu-fetching") : busy ? $_("operations-uploading") : $_(submitLabel)}
        </Button>
    </div>
</form>
