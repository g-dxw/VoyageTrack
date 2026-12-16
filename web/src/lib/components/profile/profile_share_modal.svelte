<script lang="ts">
    import { _ } from "svelte-i18n";
    import Share from "@lucide/svelte/icons/share-2";
    import Copy from "@lucide/svelte/icons/copy";
    import Download from "@lucide/svelte/icons/download";
    import * as Dialog from "#lib/components/ui/dialog/index.ts";
    import { Button } from "#lib/components/ui/button/index.ts";
    import { Input } from "#lib/components/ui/input/index.ts";
    import QrCodeWithLogo from "#lib/vendor/qr-code-with-logos/index.js";
    import { show_toast } from "#lib/stores/toast_store.svelte.ts";

    let { url }: { url: string } = $props();
    let image = $state<HTMLImageElement>();
    let qrcode: { downloadImage: () => void } | undefined;
    $effect(() => {
        if (!image) return;
        qrcode = new QrCodeWithLogo({ content: url, image, logo: { src: "/favicon.png" } });
        return () => {
            qrcode = undefined;
        };
    });

    async function copyURL() {
        try {
            await navigator.clipboard.writeText(url);
            show_toast({ text: $_("link-copied"), icon: "check", type: "success" });
        } catch {
            show_toast({ text: $_("personal-copy-error"), icon: "close", type: "error" });
        }
    }
</script>

<Dialog.Root>
    <Dialog.Trigger>
        {#snippet child({ props })}<Button {...props} variant="outline"><Share />{$_("share-profile")}</Button>{/snippet}
    </Dialog.Trigger>
    <Dialog.Content>
        <Dialog.Header>
            <Dialog.Title>{$_("share-profile")}</Dialog.Title>
            <Dialog.Description>{$_("share-profile-hint")}</Dialog.Description>
        </Dialog.Header>
        <img class="mx-auto aspect-square w-44" bind:this={image} alt={$_("qr-code")} />
        <div class="flex min-w-0 items-center gap-2">
            <Input value={url} readonly aria-label={$_("url")} onclick={(event) => event.currentTarget.select()} />
            <Button variant="outline" size="icon" aria-label={$_("copy-profile-url")} onclick={copyURL}><Copy /></Button>
        </div>
        <Dialog.Footer><Button onclick={() => qrcode?.downloadImage()}><Download />{$_("download")}</Button></Dialog.Footer>
    </Dialog.Content>
</Dialog.Root>
