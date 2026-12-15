<script lang="ts">
    import type { Review } from "#lib/models/operations.ts";
    import { _ } from "svelte-i18n";
    let {status}: {status:Review["status"]} = $props();
    const labels = {pending:"publishing-status-pending",approved:"publishing-status-approved",returned:"publishing-status-returned"} as const;
</script>
<span class="inline-flex shrink-0 rounded-md border border-input-border bg-input-background px-2 py-1 text-sm font-medium">{$_(labels[status])}</span>
