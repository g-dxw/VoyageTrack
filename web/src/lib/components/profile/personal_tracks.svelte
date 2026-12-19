<script lang="ts">
    import { onMount, type Snippet } from "svelte";
    import { goto } from "$app/navigation";
    import { page } from "$app/state";
    import { _ } from "svelte-i18n";
    import Lock from "@lucide/svelte/icons/lock-keyhole";
    import Upload from "@lucide/svelte/icons/upload";
    import Trash from "@lucide/svelte/icons/trash-2";
    import Download from "@lucide/svelte/icons/download";
    import Pencil from "@lucide/svelte/icons/pencil-line";
    import * as Card from "#lib/components/ui/card/index.ts";
    import * as Dialog from "#lib/components/ui/dialog/index.ts";
    import { Alert } from "#lib/components/ui/alert/index.ts";
    import { Badge } from "#lib/components/ui/badge/index.ts";
    import { Button } from "#lib/components/ui/button/index.ts";
    import Pagination from "#lib/components/base/pagination.svelte";
    import StatusBadge from "#lib/components/operations/status_badge.svelte";
    import PublicationAction from "./publication_action.svelte";
    import TrackImportForm from "#lib/components/trail/track_import_form.svelte";
    import type { PersonalTrack, PersonalTrackList } from "#lib/models/operations.ts";
    import CardCover from "#lib/components/trail/cover/card_cover.svelte";
    import { uploadCover } from "#lib/components/trail/cover/card.ts";
    import { formatTimeHHMM } from "#lib/util/format_util.ts";
    import { listPersonalTracks, savePersonalTrack, deletePersonalTrack, startPersonalDraft, personalTrackURL, draftTrackURL, readDraft, operationsErrorKey } from "#lib/util/operations_api.ts";
    import { show_toast } from "#lib/stores/toast_store.svelte.ts";

    let { children }: { children: Snippet } = $props();
    const currentUrl = $derived(page.shallow?.url ?? page.url);
    const uploads = $derived(currentUrl.searchParams.get("tab") !== "history");
    let importing = $state(false);
    let drawing = $state(false);
    let saving = $state(false);
    let loading = $state(true);
    let loadError = $state("");
    let list = $state<PersonalTrackList>();
    let preview = $state<PersonalTrack>();
    let removing = $state<PersonalTrack>();
    let deleting = $state(false);
    let deleteError = $state("");
    let starting = $state("");
    const publishPath = $derived(`/profile/${page.params.handle}/trails/publish`);
    let requestID = 0;

    onMount(() => { void load(1); });

    function selectTab(history: boolean) {
        const url = new URL(currentUrl.href);
        if (history) url.searchParams.set("tab", "history");
        else url.searchParams.delete("tab");
        return goto(url, { replace: true, shallow: true });
    }

    async function load(page: number) {
        const current = ++requestID;
        loading = true;
        loadError = "";
        try {
            const result = await listPersonalTracks(page);
            if (current === requestID) list = result;
        } catch (cause) {
            if (current === requestID) loadError = operationsErrorKey(cause);
        } finally {
            if (current === requestID) loading = false;
        }
    }

    async function save(name: string, file: File | null) {
        if (!file) return;
        await savePersonalTrack(name, file);
        importing = false;
        if (!uploads) await selectTab(false);
        show_toast({ type: "success", icon: "check", text: $_("personal-track-saved") });
        await load(1);
    }

    async function apply(trackId: string) {
        if (starting) return;
        starting = trackId;
        try {
            const draft = await startPersonalDraft(trackId);
            await goto(`${publishPath}/${draft.id}`);
        } catch (cause) {
            show_toast({ type: "error", icon: "close", text: $_(operationsErrorKey(cause)) });
        } finally {
            starting = "";
        }
    }

    async function remove() {
        if (!removing || deleting || !list) return;
        deleting = true;
        deleteError = "";
        try {
            await deletePersonalTrack(removing.id);
            removing = undefined;
            await load(list.items.length === 1 ? Math.max(1, list.page - 1) : list.page);
        } catch (cause) {
            deleteError = operationsErrorKey(cause);
        } finally {
            deleting = false;
        }
    }
</script>

<div class="flex flex-wrap items-center justify-between gap-3">
    <div class="flex flex-wrap gap-1 rounded-xl border bg-card p-1">
        <Button variant={uploads ? "secondary" : "ghost"} aria-pressed={uploads} onclick={() => selectTab(false)}>
            <Lock />{$_("personal-track-library")}
        </Button>
        <Button variant={uploads ? "ghost" : "secondary"} aria-pressed={!uploads} onclick={() => selectTab(true)}>
            {$_("personal-track-history")}
        </Button>
    </div>
    <div class="flex flex-wrap gap-2">
    <Button variant="outline" onclick={() => drawing = true}><Pencil/>{$_("draw-a-route")}</Button>
    <Dialog.Root bind:open={() => importing, (value) => { if (!saving) importing = value; }}>
        <Dialog.Trigger>
            {#snippet child({ props })}<Button {...props} disabled={saving}><Upload />{$_("personal-track-import")}</Button>{/snippet}
        </Dialog.Trigger>
        <Dialog.Content class="sm:max-w-md" showCloseButton={!saving}>
            <Dialog.Header>
                <Dialog.Title>{$_("personal-track-import")}</Dialog.Title>
                <Dialog.Description>{$_("personal-track-privacy")}</Dialog.Description>
            </Dialog.Header>
            <TrackImportForm bind:busy={saving} onimport={save} oncancel={() => importing = false} />
        </Dialog.Content>
    </Dialog.Root>
    </div>
</div>
{#if drawing}
    {#await import("#lib/components/operations/draw_track.svelte") then {default:DrawTrack}}
        <DrawTrack oncancel={() => drawing=false} oncreate={async (name,file) => {
            const track = await savePersonalTrack(name,file);
            drawing=false;
            if (!uploads) await selectTab(false);
            await load(1);
            await apply(track.id);
        }}/>
    {/await}
{/if}

{#if uploads}
    <section class="space-y-5" data-testid="personal-tracks" aria-busy={loading}>
        {#if loadError}
            <Alert variant="destructive">
                {$_(loadError)}
                <Button variant="link" onclick={() => load(list?.page ?? 1)}>{$_("operations-retry")}</Button>
            </Alert>
        {:else if loading}
            <p role="status" class="py-6 text-center text-muted-foreground">{$_("personal-track-loading")}</p>
        {:else if list && list.items.length}
            <ul class="trail-cover-grid">
                {#each list.items as item (item.id)}
                    {@const publication = item.publication}
                    <li class="min-w-0">
                        <Card.Root class="h-full gap-0 py-0">
                            <CardCover cover={uploadCover(item)} action={$_("operations-preview")} onpreview={() => preview = item} />
                            <Card.Content class="flex flex-1 flex-col gap-2 p-3">
                                <div class="flex flex-wrap items-center justify-between gap-2">
                                    {#if publication}
                                        <StatusBadge status={publication.status} />
                                    {:else}
                                        <Badge variant="secondary" class="h-6 gap-1.5 bg-muted text-muted-foreground"><Lock />{$_("only-me")}</Badge>
                                    {/if}
                                    {#if publication?.trailId}
                                        <Button variant="link" size="sm" href={`/trail/view/${page.params.handle}/${publication.trailId}`}>{$_("personal-track-view-public")}</Button>
                                    {:else if item.track.duration > 0}
                                        <span class="text-xs text-muted-foreground tabular-nums">{$_("publishing-recorded-duration")} {formatTimeHHMM(item.track.duration)}</span>
                                    {/if}
                                </div>
                                {#if publication?.reason}
                                    <p class="line-clamp-2 text-sm wrap-anywhere text-destructive">{$_("operations-review-reason")}：{publication.reason}</p>
                                {/if}
                                <div class="mt-auto flex flex-wrap items-center gap-2">
                                    {#if publication}
                                        <PublicationAction {publication} />
                                    {:else}
                                        <Button disabled={!!starting} onclick={() => apply(item.id)}>
                                            <Pencil/>{$_(starting === item.id ? "personal-track-preparing" : "composer-edit")}
                                        </Button>
                                    {/if}
                                    <Button variant="outline" onclick={() => preview = item}>{$_("operations-preview")}</Button>
                                    <Button variant="ghost" href={personalTrackURL(item.id)} download={item.track.filename} title={$_("composer-original")}><Download />GPX</Button>
                                    <Button class="ml-auto" variant="ghost" size="icon" aria-label={$_("delete")} disabled={publication?.status === "pending"} onclick={() => { deleteError = ""; removing = item; }}><Trash /></Button>
                                </div>
                            </Card.Content>
                        </Card.Root>
                    </li>
                {/each}
            </ul>
            <Pagination page={list.page} totalPages={list.totalPages} perPage={list.perPage} label={$_("dashboard-pagination")} onpagination={load} />
        {:else}
            <Card.Root>
                <Card.Content class="mx-auto max-w-md space-y-2 py-10 text-center">
                    <Lock class="mx-auto mb-3 size-6 text-muted-foreground" />
                    <h2 class="text-lg font-semibold">{$_("personal-track-empty")}</h2>
                    <p class="text-muted-foreground">{$_("personal-track-empty-hint")}</p>
                </Card.Content>
            </Card.Root>
        {/if}
    </section>
{:else}
    {@render children()}
{/if}

<Dialog.Root open={!!preview} onOpenChange={(next) => { if (!next) preview = undefined; }}>
    <Dialog.Content class="sm:max-w-4xl">
        {#if preview}
            <Dialog.Title class="pr-7 wrap-anywhere">{preview.name}</Dialog.Title>
            {#await import("#lib/components/publishing/track_preview.svelte")}
                <p role="status">{$_("personal-track-loading")}</p>
            {:then { default: TrackPreview }}
                {#if preview.publication}
                    {#await readDraft({ id:preview.publication.id,personal:true })}
                        <p>{$_("personal-track-loading")}</p>
                    {:then draft}
                        <TrackPreview source={draftTrackURL(draft)} document={draft.document} title={draft.name}
                            description={$_("composer-saved-copy")} downloadLabel={$_("operations-download-track")} />
                    {:catch}<Alert variant="destructive">{$_("publishing-preview-failed")}</Alert>{/await}
                {:else}
                    <TrackPreview source={personalTrackURL(preview.id)} title={$_("publishing-map-preview")}
                        description={$_("personal-track-privacy")} downloadLabel={$_("operations-download-track")} />
                {/if}
            {:catch}
                <Alert variant="destructive">{$_("publishing-preview-failed")}</Alert>
            {/await}
        {/if}
    </Dialog.Content>
</Dialog.Root>

<Dialog.Root open={!!removing} onOpenChange={(next) => { if (!next && !deleting) removing = undefined; }}>
    <Dialog.Content showCloseButton={!deleting}>
        <Dialog.Header>
            <Dialog.Title>{$_("personal-track-delete")}</Dialog.Title>
            <Dialog.Description class="wrap-anywhere">
                {$_(removing?.publication?.trailId ? "personal-track-delete-published" : removing?.publication ? "personal-track-delete-draft" : "personal-track-delete-hint", { values: { name: removing?.name ?? "" } })}
            </Dialog.Description>
        </Dialog.Header>
        {#if deleteError}<Alert variant="destructive">{$_(deleteError)}</Alert>{/if}
        <Dialog.Footer>
            <Button variant="outline" disabled={deleting} onclick={() => removing = undefined}>{$_("cancel")}</Button>
            <Button variant="destructive" disabled={deleting} onclick={remove}>{$_("delete")}</Button>
        </Dialog.Footer>
    </Dialog.Content>
</Dialog.Root>
