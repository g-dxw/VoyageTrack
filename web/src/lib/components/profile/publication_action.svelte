<script lang="ts">
    import { page } from "$app/state";
    import { _ } from "svelte-i18n";
    import { Button } from "#lib/components/ui/button/index.ts";
    import type { PersonalPublication } from "#lib/models/operations.ts";

    let { publication, fromHistory = false }: { publication: PersonalPublication; fromHistory?: boolean } = $props();
    const labels = {
        draft: "personal-track-continue",
        pending: "personal-track-view-application",
        returned: "personal-track-revise",
        published: "composer-edit",
    } as const;
</script>

<Button
    variant="outline"
    href={`/profile/${page.params.handle}/trails/publish/${publication.id}${fromHistory ? "?tab=history" : ""}`}
>
    {$_(labels[publication.status])}
</Button>
