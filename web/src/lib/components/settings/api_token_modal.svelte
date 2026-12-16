<script lang="ts">
    import { _ } from "svelte-i18n";
    import ApiTokenSuccessModal from "./api_token_success_modal.svelte";
    import Plus from "@lucide/svelte/icons/plus";
    import * as Dialog from "#lib/components/ui/dialog/index.ts";
    import * as Field from "#lib/components/ui/field/index.ts";
    import { Button } from "#lib/components/ui/button/index.ts";
    import { Input } from "#lib/components/ui/input/index.ts";
    import { Switch } from "#lib/components/ui/switch/index.ts";
    import { APITokenCreateSchema } from "#lib/models/api/api_token_schema.ts";
    import type { APIToken } from "#lib/models/api_token.ts";
    import { translateValidationError } from "#lib/util/validation_i18n.ts";

    let { onsave }: { onsave: (token: APIToken) => Promise<string | undefined> } = $props();
    let open = $state(false);
    let saving = $state(false);
    let expires = $state(false);
    let token = $state<string | undefined>();
    function setOpen(next: boolean) {
        if (saving) return;
        open = next;
        token = undefined;
        expires = false;
        errors = {};
    }
    let errors = $state<{ name?: string[]; expiration?: string[] }>({});
    const schema = APITokenCreateSchema.omit({ user: true });
    const date = new Date();
    date.setDate(date.getDate() + 1);
    const tomorrow = date.toISOString().slice(0, 10);

    async function submit(event: SubmitEvent & { currentTarget: HTMLFormElement }) {
        event.preventDefault();
        if (saving) return;
        const fields = new FormData(event.currentTarget);
        const result = schema.safeParse({
            name: String(fields.get("name") ?? "").trim(),
            expiration: expires ? fields.get("expiration") : undefined,
        });
        if (!result.success) {
            errors = result.error.flatten().fieldErrors;
            return;
        }
        saving = true;
        try {
            token = await onsave(result.data);
        } finally {
            saving = false;
        }
    }
</script>

<Dialog.Root bind:open={() => open, setOpen}>
    <Dialog.Trigger>
        {#snippet child({ props })}<Button {...props} disabled={saving}><Plus />{$_("generate-new-token")}</Button>{/snippet}
    </Dialog.Trigger>
    <Dialog.Content showCloseButton={!saving}>
        {#if token}
            <ApiTokenSuccessModal {token} />
        {:else}
            <Dialog.Header><Dialog.Title>{$_("generate-new-token")}</Dialog.Title></Dialog.Header>
            <form id="api-token-form" class="space-y-4" onsubmit={submit}>
                <Field.Field>
                    <Field.Label for="token-name">{$_("name")}</Field.Label>
                    <Input id="token-name" name="name" required autocomplete="off" aria-invalid={!!errors.name} />
                    {#if errors.name}<Field.Error>{translateValidationError(errors.name, $_)}</Field.Error>{/if}
                </Field.Field>
                <Field.Field orientation="horizontal">
                    <Field.Label for="token-expires">{$_("personal-token-expiry")}</Field.Label>
                    <Switch id="token-expires" bind:checked={expires} />
                </Field.Field>
                {#if expires}
                    <Field.Field>
                        <Field.Label for="token-expiration">{$_("expiration")}</Field.Label>
                        <Input
                            id="token-expiration"
                            name="expiration"
                            type="date"
                            required
                            min={tomorrow}
                            aria-invalid={!!errors.expiration}
                        />
                        {#if errors.expiration}<Field.Error>
                                {translateValidationError(errors.expiration, $_)}
                            </Field.Error>{/if}
                    </Field.Field>
                {/if}
            </form>
            <Dialog.Footer>
                <Button variant="outline" disabled={saving} onclick={() => setOpen(false)}>{$_("cancel")}</Button>
                <Button form="api-token-form" type="submit" name="save" disabled={saving}>{$_("save")}</Button>
            </Dialog.Footer>
        {/if}
    </Dialog.Content>
</Dialog.Root>
