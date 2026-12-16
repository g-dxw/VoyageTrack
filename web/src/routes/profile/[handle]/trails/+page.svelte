<script lang="ts">
    import { page } from "$app/state";
    import * as Card from "#lib/components/ui/card/index.ts";
    import TrailList from "#lib/components/trail/trail_list.svelte";
    import PersonalTracks from "#lib/components/profile/personal_tracks.svelte";
    import PublicationAction from "#lib/components/profile/publication_action.svelte";
    import StatusBadge from "#lib/components/operations/status_badge.svelte";
    import type { PersonalPublication } from "#lib/models/operations.ts";
    import type { Trail, TrailFilter } from "#lib/models/trail.ts";
    import { listPersonalPublications } from "#lib/util/operations_api.ts";
    import { profile_trails_index } from "#lib/stores/profile_store.ts";
    import { show_toast } from "#lib/stores/toast_store.svelte.ts";
    import { untrack } from "svelte";
    import { _ } from "svelte-i18n";

    let { data } = $props();

    let loading = $state(true);
    let publications = $state(new Map<string, PersonalPublication>());
    let requestID = 0;

    let pagination = $state({
        page: untrack(() => data.trails.page),
        totalPages: untrack(() => data.trails.totalPages),
        items: 12,
    });

    let trails = $state(untrack(() => data.trails));

    let filter: TrailFilter = $state(untrack(() => data.filter));

    function handleFilterUpdate() {
        return paginate(pagination.page);
    }

    async function paginate(newPage: number, items: number = pagination.items) {
        const current = ++requestID;
        const own = data.isOwnProfile;
        loading = true;
        publications = new Map();
        try {
            const response = await profile_trails_index(page.params.handle!, filter, newPage, items, fetch);
            if (current !== requestID) return;
            trails = response;
            pagination.page = response.page;
            pagination.totalPages = response.totalPages;
            pagination.items = items;
            if (own) {
                const ids = response.items.flatMap(trail => trail.id ? [trail.id] : []);
                if (!ids.length) return;
                const rows = await listPersonalPublications(ids);
                if (current === requestID) publications = new Map(rows.map(row => [row.trailId, row]));
            }
        } catch (e) {
            if (current !== requestID) return;
            show_toast({
                icon: "close",
                text: $_("error-loading-trails"),
                type: "error",
            });
        } finally {
            if (current === requestID) loading = false;
        }
    }
</script>

{#snippet historyActions(trail: Trail)}
    {@const publication = trail.id && publications.get(trail.id)}
    {#if publication}
        <StatusBadge status={publication.status} />
        <PublicationAction {publication} fromHistory />
    {/if}
{/snippet}

{#snippet historyList()}
    <Card.Root class="min-w-0 overflow-visible">
        <Card.Content class="min-w-0 px-0">
            <TrailList
                bind:pagination
                {loading}
                itemActions={data.isOwnProfile ? historyActions : undefined}
                fullWidthCards={true}
                bind:trails={trails.items}
                bind:filter
                onupdate={handleFilterUpdate}
                onpagination={paginate}
            />
        </Card.Content>
    </Card.Root>
{/snippet}

{#if data.isOwnProfile}
    {#key data.profile.id}
        <PersonalTracks>{@render historyList()}</PersonalTracks>
    {/key}
{:else}
    {@render historyList()}
{/if}
