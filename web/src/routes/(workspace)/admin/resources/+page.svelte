<script lang="ts">
    import { Alert } from "#lib/components/ui/alert/index.ts";
    import { Badge } from "#lib/components/ui/badge/index.ts";
    import * as Card from "#lib/components/ui/card/index.ts";
    import MetaTags from "#lib/components/base/meta_tags.svelte";
    import { _ } from "svelte-i18n";
</script>

<MetaTags title={`${$_("publishing-resources-title")} | VoyageTrack`} />
<header class="space-y-2">
    <h1 class="text-3xl font-bold">{$_("publishing-resources-title")}</h1>
    <p class="max-w-3xl text-muted-foreground">{$_("publishing-resources-description")}</p>
</header>
<Card.Root class="p-5 sm:p-6">
    <div class="flex flex-wrap items-center justify-between gap-3">
        <h2 class="text-xl font-semibold">{$_("publishing-current-source")}</h2>
        <Badge variant="secondary">{$_("publishing-source-server")}</Badge>
    </div>
    <p class="max-w-3xl text-muted-foreground">{$_("publishing-source-description")}</p>
    <dl class="grid gap-4 border-t border-border pt-4 text-sm sm:grid-cols-2">
        <div>
            <dt class="text-muted-foreground">{$_("publishing-source-access")}</dt>
            <dd class="mt-1 font-medium">{$_("publishing-source-access-value")}</dd>
        </div>
        <div>
            <dt class="text-muted-foreground">{$_("publishing-source-types")}</dt>
            <dd class="mt-1 font-medium">JPEG / PNG / WebP / SVG</dd>
        </div>
    </dl>
</Card.Root>
<Card.Root class="p-5 sm:p-6">
    <div class="flex flex-wrap items-center justify-between gap-3">
        <h2 class="text-xl font-semibold">{$_("publishing-cdn-title")}</h2>
        <Badge variant="outline">{$_("publishing-cdn-unconfigured")}</Badge>
    </div>
    <p class="max-w-3xl text-muted-foreground">{$_("publishing-cdn-description")}</p>
    <dl class="grid gap-4 border-t border-border pt-4 text-sm sm:grid-cols-2">
        <div>
            <dt class="text-muted-foreground">{$_("publishing-cdn-domain")}</dt>
            <dd class="mt-1 font-medium">{$_("publishing-cdn-unconfigured")}</dd>
        </div>
        <div>
            <dt class="text-muted-foreground">{$_("publishing-cdn-status")}</dt>
            <dd class="mt-1 font-medium">{$_("publishing-cdn-disabled")}</dd>
        </div>
    </dl>
    <Alert role="note" class="bg-muted">{$_("publishing-cdn-future-note")}</Alert>
</Card.Root>
