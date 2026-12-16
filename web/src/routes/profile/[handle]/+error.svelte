<script lang="ts">
    import { page } from "$app/state";
    import { _ } from "svelte-i18n";
    import UserRoundX from "@lucide/svelte/icons/user-round-x";
    import * as Empty from "#lib/components/ui/empty/index.ts";
    import { Button } from "#lib/components/ui/button/index.ts";
</script>

<svelte:head><title>{page.status} · VoyageTrack</title></svelte:head>
<Empty.Root class="min-h-[60svh]">
    <Empty.Header>
        <Empty.Media variant="icon"><UserRoundX /></Empty.Media>
        <Empty.Title><h1>{page.status}</h1></Empty.Title>
        <Empty.Description>{$_(page.status === 404 ? "error-not-found" : "error-unexpected")}</Empty.Description>
    </Empty.Header>
    <Button variant="outline" href="/">{$_("home")}</Button>
</Empty.Root>
