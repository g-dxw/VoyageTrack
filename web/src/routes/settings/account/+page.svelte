<script lang="ts">
    import { refreshAll } from "$app/navigation";
    import { _, locale } from "svelte-i18n";
    import KeyRound from "@lucide/svelte/icons/key-round";
    import Trash from "@lucide/svelte/icons/trash-2";
    import * as AlertDialog from "#lib/components/ui/alert-dialog/index.ts";
    import * as Card from "#lib/components/ui/card/index.ts";
    import * as Table from "#lib/components/ui/table/index.ts";
    import * as Empty from "#lib/components/ui/empty/index.ts";
    import { Button } from "#lib/components/ui/button/index.ts";
    import ApiTokenModal from "#lib/components/settings/api_token_modal.svelte";
    import EmailModal from "#lib/components/settings/email_modal.svelte";
    import PasswordModal from "#lib/components/settings/password_modal.svelte";
    import type { APIToken } from "#lib/models/api_token.ts";
    import { api_tokens_create, api_tokens_delete } from "#lib/stores/api_token_store.ts";
    import { show_toast } from "#lib/stores/toast_store.svelte.ts";
    import { currentUser, logout, users_delete, users_update, users_update_email } from "#lib/stores/user_store.ts";
    import type { PageProps } from "./$types";

    let { data }: PageProps = $props();
    const user = $derived($currentUser === undefined ? data.user : $currentUser);
    let removing = $state(false);
    let deletion = $state<"account" | APIToken | null>(null);

    function closeConfirmation(open: boolean) {
        if (!open && !removing) deletion = null;
    }

    async function refreshTokens() {
        try {
            await refreshAll();
        } catch {
            // A failed refresh must not hide a newly created, one-time secret.
            show_toast({ text: $_("personal-token-refresh-error"), icon: "close", type: "error" });
        }
    }

    async function remove() {
        const target = deletion;
        if (!target || !$currentUser || removing) return;
        removing = true;
        try {
            if (target !== "account") {
                await api_tokens_delete(target);
                await refreshTokens();
            } else {
                await users_delete($currentUser);
                await logout();
                window.location.assign("/");
            }
        } catch {
            show_toast({
                text: $_(target === "account" ? "error-deleting-account" : "error-deleting-token"),
                icon: "close",
                type: "error",
            });
        } finally {
            removing = false;
            deletion = null;
        }
    }

    async function updateEmail(email: string, currentPassword: string) {
        if (!$currentUser) return false;
        try {
            await users_update_email($currentUser.id, email, currentPassword);
            show_toast({ text: $_("email-updated"), icon: "check", type: "success" });
            return true;
        } catch {
            show_toast({ text: $_("error-updating-email"), icon: "close", type: "error" });
            return false;
        }
    }

    async function updatePassword(credentials: { oldPassword: string; password: string; passwordConfirm: string }) {
        if (!$currentUser) return false;
        try {
            await users_update({ ...$currentUser, ...credentials });
            show_toast({ text: $_("password-updated"), icon: "check", type: "success" });
            return true;
        } catch {
            show_toast({ text: $_("error-updating-password"), icon: "close", type: "error" });
            return false;
        }
    }

    async function generateAPIToken(token: APIToken) {
        try {
            const response = await api_tokens_create(token);
            void refreshTokens();
            return response.rawToken;
        } catch {
            show_toast({ text: $_("error-generating-token"), icon: "close", type: "error" });
            return undefined;
        }
    }
</script>

{#if user}
    <Card.Root>
        <Card.Content class="flex flex-wrap items-center justify-between gap-4">
            <div class="min-w-0 space-y-1">
                <h2 class="text-base font-semibold">{$_("login-details")}</h2>
                <p class="break-all text-muted-foreground">{user.email}</p>
            </div>
            <div class="flex flex-wrap gap-2">
                <EmailModal email={user.email} onsave={updateEmail} />
                <PasswordModal onsave={updatePassword} />
            </div>
        </Card.Content>
    </Card.Root>
    <Card.Root>
        <Card.Header class="flex flex-wrap items-center justify-between gap-3 border-b border-border">
            <div class="space-y-1">
                <h2 class="text-base font-semibold">{$_("api-tokens")}</h2>
                <Card.Description>{$_("api-tokens-hint")}</Card.Description>
            </div>
            <ApiTokenModal onsave={generateAPIToken} />
        </Card.Header>
        {#if !data.apiTokens.items.length}
            <Empty.Root>
                <Empty.Media variant="icon"><KeyRound /></Empty.Media>
                <Empty.Description>{$_("no-api-tokens")}</Empty.Description>
            </Empty.Root>
        {:else}
            <Card.Content>
                <Table.Root>
                    <Table.Header>
                        <Table.Row>
                            <Table.Head>{$_("name")}</Table.Head>
                            <Table.Head>{$_("expiration")}</Table.Head>
                            <Table.Head>{$_("last-used")}</Table.Head>
                            <Table.Head><span class="sr-only">{$_("delete-api-token")}</span></Table.Head>
                        </Table.Row>
                    </Table.Header>
                    <Table.Body>
                        {#each data.apiTokens.items as token (token.id)}
                            <Table.Row>
                                <Table.Cell class="max-w-52 whitespace-normal break-all font-medium">
                                    {token.name}
                                </Table.Cell>
                                <Table.Cell>
                                    {token.expiration
                                        ? new Date(token.expiration).toLocaleDateString($locale ?? undefined, {
                                              timeZone: "UTC",
                                          })
                                        : $_("never")}
                                </Table.Cell>
                                <Table.Cell>
                                    {token.last_used
                                        ? new Date(token.last_used).toLocaleString($locale ?? undefined, {
                                              dateStyle: "short",
                                              timeStyle: "short",
                                          })
                                        : "—"}
                                </Table.Cell>
                                <Table.Cell class="text-right">
                                    <Button
                                        variant="ghost"
                                        size="icon"
                                        class="text-destructive"
                                        onclick={() => (deletion = token)}
                                        aria-label={$_("delete-api-token")}
                                    >
                                        <Trash />
                                    </Button>
                                </Table.Cell>
                            </Table.Row>
                        {/each}
                    </Table.Body>
                </Table.Root>
            </Card.Content>
        {/if}
    </Card.Root>
    <Card.Root class="ring-destructive/25">
        <Card.Content class="flex flex-wrap items-center justify-between gap-4">
            <div class="space-y-1">
                <h2 class="text-base font-semibold text-destructive">{$_("danger-zone")}</h2>
                <Card.Description>{$_("personal-delete-hint")}</Card.Description>
            </div>
            <Button variant="destructive" id="delete-account" onclick={() => (deletion = "account")}>
                <Trash />{$_("delete-account")}
            </Button>
        </Card.Content>
    </Card.Root>
    <AlertDialog.Root bind:open={() => !!deletion, closeConfirmation}>
        <AlertDialog.Content>
            {@const confirmToken = deletion !== "account" && deletion}
            <AlertDialog.Header>
                <AlertDialog.Title>{$_(confirmToken ? "delete-api-token" : "delete-account")}</AlertDialog.Title>
                <AlertDialog.Description class="wrap-anywhere">
                    {confirmToken
                        ? $_("personal-token-confirm", { values: { name: confirmToken.name } })
                        : $_("account-delete-confirm")}
                </AlertDialog.Description>
            </AlertDialog.Header>
            <AlertDialog.Footer>
                <AlertDialog.Cancel disabled={removing}>{$_("cancel")}</AlertDialog.Cancel>
                <AlertDialog.Action variant="destructive" name="delete" disabled={removing} onclick={remove}>
                    {$_("delete")}
                </AlertDialog.Action>
            </AlertDialog.Footer>
        </AlertDialog.Content>
    </AlertDialog.Root>
{/if}
