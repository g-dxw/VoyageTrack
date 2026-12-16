<script lang="ts">
    import { Badge } from "#lib/components/ui/badge/index.ts";
    import type { Draft, Review } from "#lib/models/operations.ts";
    import { _ } from "svelte-i18n";

    let { status }: { status: Draft["status"] | Review["status"] } = $props();
    const states = {
        draft: ["operations-status-draft", "bg-muted text-muted-foreground"],
        pending: ["operations-status-pending", "bg-amber-50 text-amber-800 dark:bg-amber-950 dark:text-amber-300"],
        returned: ["operations-status-returned", "bg-rose-50 text-rose-800 dark:bg-rose-950 dark:text-rose-300"],
        published: [
            "operations-status-published",
            "bg-emerald-50 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300",
        ],
        approved: ["publishing-status-approved", "bg-emerald-50 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300"],
    } as const;
</script>

<Badge class={["h-6 gap-1.5", states[status][1]]}>
    <span aria-hidden="true" class="size-1.5 rounded-full bg-current"></span>{$_(states[status][0])}
</Badge>
