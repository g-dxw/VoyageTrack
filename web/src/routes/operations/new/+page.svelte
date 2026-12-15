<script lang="ts">
    import { goto } from "$app/navigation";
    import { page } from "$app/state";
    import { onMount } from "svelte";
    import { _ } from "svelte-i18n";
    import type { PageData } from "./$types";
    import type { Draft } from "#lib/models/operations.ts";
    import { createDraft, operationsErrorKey, uploadTrack } from "#lib/util/operations_api.ts";
    import OperationsShell from "#lib/components/operations/operations_shell.svelte";
    let { data }: { data: PageData } = $props();
    let name = $state("");
    let file = $state<File | null>(null);
    let created = $state<Draft | null>(null);
    let busy = $state(false);
    let errorKey = $state("");
    let failedAdoption = $state("");
    const uid = $props.id();
    onMount(() => { if (data.trailId) void adopt(data.trailId); });
    function selectFile(event: Event) {
        const input = event.currentTarget as HTMLInputElement;
        file = input.files?.[0] ?? null;
        errorKey = "";
        if (file && !name) name = file.name.replace(/\.[^.]+$/, "");
    }
    async function start() {
        if (busy) return;
        if (file && !/\.(gpx|fit|tcx|kml|kmz)$/i.test(file.name)) { errorKey = "operations-track-type-error"; return; }
        if (file && file.size > 20 * 1024 * 1024) { errorKey = "operations-track-size-error"; return; }
        busy = true; errorKey = "";
        try {
            let draft = created ?? await createDraft({ name: name.trim() || $_("operations-untitled-trail") });
            created = draft;
            if (file) { draft = await uploadTrack(draft.id, draft.revision, file); created = draft; }
            await goto(`/operations/${draft.id}`);
        } catch (cause) { errorKey = operationsErrorKey(cause); }
        finally { busy = false; }
    }
    async function adopt(trailId: string) {
        if (busy) return;
        busy = true; errorKey = ""; failedAdoption = "";
        try { const draft = await createDraft({ trailId }); await goto(`/operations/${draft.id}`); }
        catch (cause) { errorKey = operationsErrorKey(cause); failedAdoption = trailId; }
        finally { busy = false; }
    }
    function legacyHref(number: number) {
        const params = new URLSearchParams(page.url.search);
        params.delete("trailId"); params.set("legacyPage", String(number));
        return `/operations/new?${params}`;
    }
</script>
<svelte:head><title>{$_("operations-new-trail")} · VoyageTrack</title></svelte:head>
<OperationsShell>
    <div class="mx-auto max-w-4xl space-y-6" data-testid="operations-new-trail">
        <header><a href="/operations" class="inline-flex min-h-11 items-center text-sm underline">{$_("operations-back-to-trails")}</a><h1 class="mt-2 text-3xl font-semibold">{$_("operations-new-trail")}</h1><p class="mt-2 text-sm text-content/70">{$_("operations-new-help")}</p></header>
        {#if errorKey}<div role="alert" class="space-y-3 rounded-xl border border-input-border p-4"><p>{$_(errorKey)}</p>{#if created}<p class="text-sm">{$_("operations-upload-draft-preserved")}</p><a class="inline-flex min-h-11 items-center text-sm underline" href={`/operations/${created.id}`}>{$_("operations-open-created-draft")}</a>{/if}{#if failedAdoption}<button class="btn-secondary min-h-11 px-4 py-2" disabled={busy} onclick={() => adopt(failedAdoption)}>{$_("operations-retry")}</button>{/if}</div>{/if}
        <form class="space-y-5 rounded-xl border border-input-border p-5 sm:p-6" onsubmit={event => { event.preventDefault(); void start(); }}>
            <h2 class="text-2xl font-semibold">{$_("operations-upload-new-track")}</h2>
            <fieldset disabled={busy} class="space-y-4"><label for={`${uid}-name`} class="block font-medium">{$_("operations-trail-name")}<input id={`${uid}-name`} bind:value={name} maxlength="240" class="mt-2 min-h-11 w-full rounded-lg border border-input-border bg-input-background px-3 py-2" /></label><label for={`${uid}-file`} class="block font-medium">{$_("operations-track-file")}<input id={`${uid}-file`} type="file" accept=".gpx,.fit,.tcx,.kml,.kmz" onchange={selectFile} class="mt-2 block min-h-11 w-full rounded-lg border border-input-border bg-input-background p-3 text-sm" /></label><p class="text-sm text-content/70">{$_("operations-track-formats")}</p></fieldset>
            {#if file}<p class="break-words text-sm">{file.name} · {(file.size / 1024 / 1024).toFixed(2)} MB</p>{/if}
            <button type="submit" class="btn-primary min-h-11 px-4 py-2" disabled={busy}>{busy ? $_("operations-uploading") : created ? $_("operations-retry-upload") : file ? $_("operations-import-and-edit") : $_("operations-create-empty-draft")}</button>
        </form>
        <section class="space-y-4 rounded-xl border border-input-border p-5 sm:p-6"><div><h2 class="text-2xl font-semibold">{$_("operations-adopt-legacy")}</h2><p class="mt-2 text-sm text-content/70">{$_("operations-adopt-help")}</p></div>
            <form method="GET" action="/operations/new" class="flex flex-wrap items-end gap-3"><label for={`${uid}-legacy-search`} class="min-w-0 grow text-sm font-medium">{$_("operations-search-trails")}<input id={`${uid}-legacy-search`} type="search" name="legacyQ" value={page.url.searchParams.get("legacyQ") ?? ""} class="mt-1 min-h-11 w-full rounded-lg border border-input-border bg-input-background px-3 py-2" /></label><button class="btn-secondary min-h-11 px-4 py-2" disabled={busy}>{$_("operations-search")}</button></form>
            {#if data.legacyError}<div role="alert" class="space-y-2"><p>{$_(data.legacyError)}</p><a href="/operations/new" class="inline-flex min-h-11 items-center text-sm underline">{$_("operations-retry")}</a></div>{:else if data.legacyTrails}
                {#if !data.legacyTrails.items.length}<p class="py-4 text-sm text-content/70">{$_("operations-no-legacy-trails")}</p>{/if}
                <ul class="divide-y divide-input-border">{#each data.legacyTrails.items as trail (trail.id)}<li class="flex flex-wrap items-center justify-between gap-3 py-3"><div class="min-w-0"><p class="break-words font-medium">{trail.name}</p><p class="text-sm text-content/70">{(trail.distance / 1000).toFixed(2)} km · {$_("operations-ascent")} {Math.round(trail.elevation_gain)} m</p></div><button class="btn-secondary min-h-11 px-3 py-2" disabled={busy} onclick={() => adopt(trail.id)}>{$_("operations-use-existing-track")}</button></li>{/each}</ul>
                <nav class="flex flex-wrap items-center justify-between gap-3" aria-label={$_("operations-pagination")}><span class="text-sm">{$_("operations-page-count", { values: { page: data.legacyTrails.page, pages: Math.max(data.legacyTrails.totalPages, 1) } })}</span><div class="flex gap-2">{#if data.legacyTrails.page > 1}<a class="btn-secondary inline-flex min-h-11 items-center px-3 py-2" href={legacyHref(data.legacyTrails.page - 1)}>{$_("operations-previous-page")}</a>{/if}{#if data.legacyTrails.page < data.legacyTrails.totalPages}<a class="btn-secondary inline-flex min-h-11 items-center px-3 py-2" href={legacyHref(data.legacyTrails.page + 1)}>{$_("operations-next-page")}</a>{/if}</div></nav>
            {/if}
        </section>
    </div>
</OperationsShell>
