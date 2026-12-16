<script lang="ts">
    import { _ } from "svelte-i18n";
    import { z } from "zod";
    import Lock from "@lucide/svelte/icons/lock-keyhole";
    import * as Dialog from "#lib/components/ui/dialog/index.ts";
    import * as Field from "#lib/components/ui/field/index.ts";
    import { Button } from "#lib/components/ui/button/index.ts";
    import { Input } from "#lib/components/ui/input/index.ts";
    import { translateValidationError } from "#lib/util/validation_i18n.ts";

    const password = z.string().min(8).max(72);
    const schema = z
        .object({ oldPassword: password, password, passwordConfirm: password })
        .refine((d) => d.password === d.passwordConfirm, { message: "passwords-must-match", path: ["passwordConfirm"] });
    type Credentials = z.infer<typeof schema>;
    const fields = [
        { name: "oldPassword", label: "current-password", autocomplete: "current-password" },
        { name: "password", label: "new-password", autocomplete: "new-password" },
        { name: "passwordConfirm", label: "password-confirm", autocomplete: "new-password" },
    ] as const;
    let { onsave }: { onsave: (data: Credentials) => Promise<boolean> } = $props();
    let open = $state(false);
    let saving = $state(false);
    let errors = $state<Partial<Record<keyof Credentials, string[]>>>({});

    async function submit(event: SubmitEvent & { currentTarget: HTMLFormElement }) {
        event.preventDefault();
        if (saving) return;
        const result = schema.safeParse(Object.fromEntries(new FormData(event.currentTarget)));
        if (!result.success) {
            errors = result.error.flatten().fieldErrors;
            return;
        }
        errors = {};
        saving = true;
        try {
            if (await onsave(result.data)) open = false;
        } finally {
            saving = false;
        }
    }
</script>

<Dialog.Root bind:open onOpenChange={() => (errors = {})}>
    <Dialog.Trigger>
        {#snippet child({ props })}<Button {...props} variant="outline" disabled={saving}>
                <Lock />{$_("change-password")}
            </Button>{/snippet}
    </Dialog.Trigger>
    <Dialog.Content>
        <Dialog.Header><Dialog.Title>{$_("change-password")}</Dialog.Title></Dialog.Header>
        <form id="password-form" class="space-y-4" onsubmit={submit}>
            {#each fields as field}
                {@const error = errors[field.name]}
                <Field.Field>
                    <Field.Label for={`account-${field.name}`}>{$_(field.label)}</Field.Label>
                    <Input
                        id={`account-${field.name}`}
                        name={field.name}
                        autocomplete={field.autocomplete}
                        type="password"
                        required
                        aria-invalid={!!error}
                        aria-describedby={error ? `${field.name}-error` : undefined}
                    />
                    {#if error}<Field.Error id={`${field.name}-error`}>
                            {translateValidationError(error, $_)}
                        </Field.Error>{/if}
                </Field.Field>
            {/each}
        </form>
        <Dialog.Footer>
            <Button variant="outline" onclick={() => (open = false)}>{$_("cancel")}</Button>
            <Button form="password-form" type="submit" name="save" disabled={saving}>{$_("save")}</Button>
        </Dialog.Footer>
    </Dialog.Content>
</Dialog.Root>
