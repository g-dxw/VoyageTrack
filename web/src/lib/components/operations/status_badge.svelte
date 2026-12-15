<script lang="ts">
    import type { Draft } from "#lib/models/operations.ts";
    import { _ } from "svelte-i18n";
    let { status }: { status: Draft["status"] } = $props();
    const labels = {
        draft: "operations-status-draft", pending: "operations-status-pending",
        returned: "operations-status-returned", published: "operations-status-published",
    } as const;
</script>
<span class="inline-flex rounded-md border border-input-border bg-input-background px-2 py-1 text-sm font-medium">{$_(labels[status])}</span>
