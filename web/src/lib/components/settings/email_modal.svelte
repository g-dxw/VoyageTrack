<script lang="ts">
    import { _ } from "svelte-i18n";
    import { z } from "zod";
    import Mail from "@lucide/svelte/icons/mail";
    import * as Dialog from "#lib/components/ui/dialog/index.ts";
    import * as Field from "#lib/components/ui/field/index.ts";
    import { Button } from "#lib/components/ui/button/index.ts";
    import { Input } from "#lib/components/ui/input/index.ts";

    let { email = "", onsave }: { email?: string; onsave: (email: string, currentPassword: string) => Promise<boolean> } =
        $props();
    let open = $state(false);
    let saving = $state(false);
    let invalid = $state(false);

    async function submit(event: SubmitEvent & { currentTarget: HTMLFormElement }) {
        event.preventDefault();
        if (saving) return;
        const fields = new FormData(event.currentTarget);
        const address = z.string().email().safeParse(fields.get("email"));
        invalid = !address.success;
        if (!address.success) return;
        saving = true;
        try {
            if (await onsave(address.data, String(fields.get("currentPassword") ?? ""))) open = false;
        } finally {
            saving = false;
        }
    }
</script>

<Dialog.Root bind:open onOpenChange={() => (invalid = false)}>
    <Dialog.Trigger>
        {#snippet child({ props })}<Button {...props} variant="outline" disabled={saving}>
                <Mail />{$_("change-email")}
            </Button>{/snippet}
    </Dialog.Trigger>
    <Dialog.Content>
        <Dialog.Header><Dialog.Title>{$_("change-email")}</Dialog.Title></Dialog.Header>
        <form id="email-form" class="space-y-4" onsubmit={submit}>
            <Field.Field>
                <Field.Label for="account-email">{$_("email")}</Field.Label>
                <Input
                    id="account-email"
                    type="email"
                    name="email"
                    autocomplete="email"
                    required
                    value={email}
                    aria-invalid={invalid}
                />
                {#if invalid}<Field.Error>{$_("not-a-valid-email-address")}</Field.Error>{/if}
            </Field.Field>
            <Field.Field>
                <Field.Label for="email-password">{$_("current-password")}</Field.Label>
                <Input id="email-password" type="password" name="currentPassword" autocomplete="current-password" required />
            </Field.Field>
        </form>
        <Dialog.Footer>
            <Button variant="outline" onclick={() => (open = false)}>{$_("cancel")}</Button>
            <Button form="email-form" type="submit" name="save" disabled={saving}>{$_("save")}</Button>
        </Dialog.Footer>
    </Dialog.Content>
</Dialog.Root>
