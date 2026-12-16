<script lang="ts">
    import { _ } from "svelte-i18n";
    import Copy from "@lucide/svelte/icons/copy";
    import Check from "@lucide/svelte/icons/check";
    import * as Dialog from "#lib/components/ui/dialog/index.ts";
    import { Button } from "#lib/components/ui/button/index.ts";
    import { Input } from "#lib/components/ui/input/index.ts";

    let { token }: { token: string } = $props();
    let copied = $state(false);
    let failed = $state(false);

    async function copy() {
        try {
            await navigator.clipboard.writeText(token);
            copied = true;
            failed = false;
        } catch {
            failed = true;
        }
    }
</script>

<Dialog.Header aria-live="polite">
    <Dialog.Title>{$_("new-token-generated")}</Dialog.Title>
    <Dialog.Description>{$_("api-token-copy-warning")}</Dialog.Description>
</Dialog.Header>
<div class="flex min-w-0 items-center gap-2">
    <Input aria-label={$_("new-token-generated")} value={token} readonly onclick={(event) => event.currentTarget.select()} />
    <Button variant="outline" size="icon" onclick={copy} aria-label={$_("copy-token")}>
        {#if copied}<Check />{:else}<Copy />{/if}
    </Button>
</div>
{#if failed}<p role="alert" class="text-destructive">{$_("personal-copy-error")}</p>{/if}
<Dialog.Footer>
    <Dialog.Close>{#snippet child({ props })}<Button {...props}>{$_("close")}</Button>{/snippet}</Dialog.Close>
</Dialog.Footer>
