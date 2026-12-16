<script lang="ts">
    import { Button } from "#lib/components/ui/button/index.ts";
    import { Input } from "#lib/components/ui/input/index.ts";
    import { Label } from "#lib/components/ui/label/index.ts";
    import { Alert } from "#lib/components/ui/alert/index.ts";
    import * as Card from "#lib/components/ui/card/index.ts";
    import Pagination from "#lib/components/base/pagination.svelte";
    import { goto } from "$app/navigation";
    import { page } from "$app/state";
    import { onMount } from "svelte";
    import { _ } from "svelte-i18n";
    import TrackImportForm from "#lib/components/trail/track_import_form.svelte";
    import type { PageData } from "./$types";
    import type { Draft } from "#lib/models/operations.ts";
    import { createDraft, operationsErrorKey, uploadTrack } from "#lib/util/operations_api.ts";
    let { data }: { data: PageData } = $props();
    let created = $state<Draft | null>(null);
    let busy = $state(false);
    let errorKey = $state("");
    let failedAdoption = $state("");
    const uid = $props.id();
    onMount(() => {
        if (data.trailId) void adopt(data.trailId);
    });
    async function start(name: string, file: File | null) {
        errorKey = "";
        let draft = created ?? (await createDraft({ name }));
        created = draft;
        if (file) {
            draft = await uploadTrack(draft.id, draft.revision, file);
            created = draft;
        }
        await goto(`/operations/${draft.id}`);
    }
    async function adopt(trailId: string) {
        if (busy) return;
        busy = true;
        errorKey = "";
        failedAdoption = "";
        try {
            const draft = await createDraft({ trailId });
            await goto(`/operations/${draft.id}`);
        } catch (cause) {
            errorKey = operationsErrorKey(cause);
            failedAdoption = trailId;
        } finally {
            busy = false;
        }
    }
    function legacyHref(number: number) {
        const params = new URLSearchParams(page.url.search);
        params.delete("trailId");
        params.set("legacyPage", String(number));
        return `/operations/new?${params}`;
    }
</script>

<svelte:head><title>{$_("operations-new-trail")} · VoyageTrack</title></svelte:head>
<div class="mx-auto max-w-4xl space-y-6" data-testid="operations-new-trail">
    <header>
        <a href="/operations" class="inline-flex items-center text-sm font-medium text-accent-foreground hover:underline">
            {$_("operations-back-to-trails")}
        </a>
        <h1 class="mt-2 text-3xl font-semibold">{$_("operations-new-trail")}</h1>
        <p class="mt-2 text-sm text-muted-foreground">{$_("operations-new-help")}</p>
    </header>
    {#if errorKey || (created && !busy)}<Alert variant="destructive" class="justify-items-start gap-3">
            {#if errorKey}<p>{$_(errorKey)}</p>{/if}
            {#if created}<p class="text-sm">{$_("operations-upload-draft-preserved")}</p>
                <a
                    class="inline-flex items-center text-sm font-medium text-accent-foreground hover:underline"
                    href={`/operations/${created.id}`}
                >
                    {$_("operations-open-created-draft")}
                </a>{/if}{#if failedAdoption}<Button variant="outline" disabled={busy} onclick={() => adopt(failedAdoption)}>
                    {$_("operations-retry")}
                </Button>{/if}
        </Alert>{/if}
    <Card.Root class="p-5 sm:p-6">
        <h2 class="text-2xl font-semibold">{$_("operations-upload-new-track")}</h2>
        <TrackImportForm bind:busy allowEmpty retry={!!created} onimport={start} />
    </Card.Root>
    <Card.Root class="p-5 sm:p-6">
        <div>
            <h2 class="text-2xl font-semibold">{$_("operations-adopt-legacy")}</h2>
            <p class="mt-2 text-sm text-muted-foreground">{$_("operations-adopt-help")}</p>
        </div>
        <form method="GET" action="/operations/new" class="flex flex-wrap items-end gap-3">
            <div class="min-w-0 grow space-y-2">
                <Label for={`${uid}-legacy-search`}>{$_("operations-search-trails")}</Label><Input
                    id={`${uid}-legacy-search`}
                    type="search"
                    name="legacyQ"
                    value={page.url.searchParams.get("legacyQ") ?? ""}
                />
            </div>
            <Button type="submit" variant="outline" disabled={busy}>{$_("operations-search")}</Button>
        </form>
        {#if data.legacyError}<Alert variant="destructive" class="justify-items-start gap-3">
                <p>{$_(data.legacyError)}</p>
                <a
                    href="/operations/new"
                    class="inline-flex items-center text-sm font-medium text-accent-foreground hover:underline"
                >
                    {$_("operations-retry")}
                </a>
            </Alert>{:else if data.legacyTrails}
            {#if !data.legacyTrails.items.length}<p class="py-4 text-sm text-muted-foreground">
                    {$_("operations-no-legacy-trails")}
                </p>{/if}
            <ul class="divide-y divide-border">
                {#each data.legacyTrails.items as trail (trail.id)}<li
                        class="flex flex-wrap items-center justify-between gap-3 py-3"
                    >
                        <div class="min-w-0">
                            <p class="wrap-anywhere font-medium">{trail.name}</p>
                            <p class="text-sm text-muted-foreground">
                                {(trail.distance / 1000).toFixed(2)} km · {$_("operations-ascent")}
                                {Math.round(trail.elevation_gain)} m
                            </p>
                        </div>
                        <Button variant="outline" disabled={busy} onclick={() => adopt(trail.id)}>
                            {$_("operations-use-existing-track")}
                        </Button>
                    </li>{/each}
            </ul>
            <Pagination
                page={data.legacyTrails.page}
                totalPages={data.legacyTrails.totalPages}
                perPage={data.legacyTrails.perPage}
                onpagination={(next) => void goto(legacyHref(next))}
            />
        {/if}
    </Card.Root>
</div>
