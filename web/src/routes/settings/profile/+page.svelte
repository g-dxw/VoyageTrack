<script lang="ts">
    import { untrack } from "svelte";
    import { _ } from "svelte-i18n";
    import Camera from "@lucide/svelte/icons/camera";
    import ArrowUpRight from "@lucide/svelte/icons/arrow-up-right";
    import Loader from "@lucide/svelte/icons/loader-circle";
    import * as Avatar from "#lib/components/ui/avatar/index.ts";
    import * as Card from "#lib/components/ui/card/index.ts";
    import { Button } from "#lib/components/ui/button/index.ts";
    import { Input } from "#lib/components/ui/input/index.ts";
    import Editor from "#lib/components/base/editor.svelte";
    import { settings_update } from "#lib/stores/settings_store.ts";
    import { show_toast } from "#lib/stores/toast_store.svelte.ts";
    import { currentUser, users_update } from "#lib/stores/user_store.ts";
    import { getFileURL } from "#lib/util/file_util.ts";
    import { avatarUploadErrorMessage } from "#lib/util/avatar_upload_error.ts";
    import type { PageProps } from "./$types";

    let { data }: PageProps = $props();
    const user = $derived($currentUser === undefined ? data.user : $currentUser);
    let avatarInput = $state<HTMLInputElement | null>(null);
    let uploading = $state(false);
    let saving = $state(false);
    let savedBio = $state(untrack(() => data.settings?.bio ?? ""));
    let bio = $state(untrack(() => savedBio));

    async function handleAvatarSelection(event: Event & { currentTarget: HTMLInputElement }) {
        const input = event.currentTarget;
        const file = input.files?.[0];
        if (!$currentUser || !file || uploading) return;
        uploading = true;
        try {
            await users_update($currentUser, file);
            show_toast({ type: "success", icon: "check", text: $_("settings-saved") });
        } catch (error) {
            const message = avatarUploadErrorMessage(error);
            show_toast({ type: "error", icon: "close", text: $_(message.key, { values: message.values }) }, 7000);
        } finally {
            input.value = "";
            uploading = false;
        }
    }

    async function handleBioSave() {
        if (!data.settings?.id || saving) return;
        const submitted = bio;
        saving = true;
        try {
            await settings_update({ id: data.settings.id, bio: submitted });
            savedBio = submitted;
            show_toast({ type: "success", icon: "check", text: $_("settings-saved") });
        } catch {
            show_toast({ type: "error", icon: "close", text: $_("error-saving-bio") });
        } finally {
            saving = false;
        }
    }
</script>

{#if user}
    <Card.Root>
        <Card.Header class="flex items-center justify-between gap-2">
            <h2 class="text-base font-semibold">{$_("profile")}</h2>
            <Button variant="link" href={`/profile/@${user.username?.toLowerCase()}`}>
                {$_("view-profile")}<ArrowUpRight />
            </Button>
        </Card.Header>
        <Card.Content class="flex flex-wrap items-center gap-4 pb-2">
            <Avatar.Root class="size-16 sm:size-20">
                {#if user.avatar}<Avatar.Image src={getFileURL(user, user.avatar, "300x300")} alt={$_("avatar")} />{/if}
                <Avatar.Fallback class="bg-accent text-xl font-semibold text-accent-foreground">
                    {user.username?.slice(0, 2).toUpperCase()}
                </Avatar.Fallback>
            </Avatar.Root>
            <div class="min-w-0 flex-1 space-y-1 break-all">
                <p class="text-lg font-semibold">{user.username}</p>
                <p class="text-muted-foreground">{user.email}</p>
            </div>
            <Button variant="outline" class="max-sm:w-full" disabled={uploading} onclick={() => avatarInput?.click()}>
                {#if uploading}<Loader class="animate-spin" />{:else}<Camera />{/if}{$_("change-avatar")}
            </Button>
            <Input
                type="file"
                class="hidden"
                name="avatar"
                aria-label={$_("open-file-browser")}
                bind:ref={avatarInput}
                accept="image/jpeg,image/png,image/gif,image/webp,image/svg+xml"
                onchange={handleAvatarSelection}
            />
        </Card.Content>
    </Card.Root>
    <Card.Root class="overflow-visible">
        <Card.Header>
            <h2 class="text-base font-semibold">{$_("bio")}</h2>
            <Card.Description>{$_("profile-bio-hint")}</Card.Description>
        </Card.Header>
        <Card.Content>
            <Editor bind:value={bio} extraClasses="min-h-40 max-w-none" />
        </Card.Content>
        <Card.Footer class="justify-end gap-2">
            {#if bio !== savedBio}<Button variant="outline" disabled={saving} onclick={() => (bio = savedBio)}>
                    {$_("cancel")}
                </Button>{/if}
            <Button onclick={handleBioSave} disabled={!data.settings?.id || saving || savedBio === bio}>
                {#if saving}<Loader class="animate-spin" />{/if}{$_("save")}
            </Button>
        </Card.Footer>
    </Card.Root>
{/if}
