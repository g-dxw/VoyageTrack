<script module lang="ts">
    export type DropdownItem = {
        text: string;
        value: any;
        icon?: string;
        href?: string;
        separator?: boolean;
        danger?: boolean;
    };
</script>

<script lang="ts">
    import { closeDropdownOnEscape } from "#lib/util/dropdown_escape.ts";
    import { tick, type Snippet } from "svelte";
    import { fly } from "svelte/transition";
    import { _ } from "svelte-i18n";

    interface Props {
        items?: DropdownItem[];
        size?: string;
        children?: Snippet<[any]>;
        onchange?: (item: DropdownItem) => void;
    }

    let { items = [], size = "regular", children, onchange }: Props = $props();

    let isOpen = $state(false);
    let dropdownRoot: HTMLDivElement;
    function handleEscape(event: KeyboardEvent) {
        if (isOpen) closeDropdownOnEscape(event, dropdownRoot, () => isOpen = false);
    }

    let dropdownElement: HTMLUListElement | undefined = $state();
    let dropdownToggleElement: HTMLDivElement;

    export async function toggleMenu(e: MouseEvent) {
        e.stopPropagation();
        e.preventDefault();

        isOpen = !isOpen;

        if (isOpen && dropdownElement) {
            await tick();

            const toggleRect = dropdownToggleElement.getBoundingClientRect();
            const dropdownRect = dropdownElement.getBoundingClientRect();
            dropdownElement.style.visibility = "";

            // Viewport dimensions
            const viewportHeight = window.innerHeight;
            const spaceBelowViewport = viewportHeight - toggleRect.bottom;
            const spaceAboveViewport = toggleRect.top;

            // Container dimensions
            const scrollContainer =
                dropdownElement.closest(".scroll-x-only") ?? document.body;
            const containerRect = scrollContainer.getBoundingClientRect();
            const spaceBelowContainer =
                containerRect.bottom - toggleRect.bottom;
            const spaceAboveContainer = toggleRect.top - containerRect.top;

            // Effective space
            const spaceBelow = Math.min(
                spaceBelowViewport,
                spaceBelowContainer,
            );
            const spaceAbove = Math.min(
                spaceAboveViewport,
                spaceAboveContainer,
            );

            // Determine direction
            const openUpward =
                spaceBelow < dropdownRect.height &&
                spaceAbove > dropdownRect.height;

            if (openUpward) {
                dropdownElement.classList.remove("rounded-b-xl");
                dropdownElement.classList.add("rounded-t-xl");
                dropdownElement.style.top = `${-8 - dropdownRect.height}px`;
            } else {
                dropdownElement.classList.remove("rounded-t-xl");
                dropdownElement.classList.add("rounded-b-xl");
                dropdownElement.style.top = `${toggleRect.height + 8}px`;
            }
        }
    }

    function closeMenu() {
        isOpen = false;
    }

    function handleItemClick(
        e: MouseEvent,
        item: { text: string; value: any },
    ) {
        e.preventDefault();
        e.stopPropagation();
        onchange?.(item);
        closeMenu();
    }

    function handleWindowClick(e: MouseEvent) {
        if (
            (e.target as HTMLElement).parentElement?.classList.contains(
                "dropdown-toggle",
            )
        ) {
            return;
        }

        isOpen = false;
    }
</script>

<svelte:window onmouseup={handleWindowClick} onkeydown={handleEscape} />

<div class="dropdown relative" bind:this={dropdownRoot}>
    <div class="dropdown-toggle" bind:this={dropdownToggleElement}>
        {#if children}{@render children({ toggleMenu })}{:else}
            <button
                aria-label={$_("toggle-menu")}
                class="btn-icon flex items-center justify-center"
                onclick={toggleMenu}
                type="button"
            >
                <i class="fa fa-ellipsis-vertical text-{size}"></i>
            </button>
        {/if}
    </div>

    {#if isOpen}
        <ul
            class="menu absolute w-max max-w-[calc(100vw-2rem)] bg-menu-background border border-input-border shadow-md rounded-l-xl rounded-b-xl right-0 overflow-hidden"
            class:none={isOpen}
            style="z-index: 1001"
            in:fly={{ y: -10, duration: 150 }}
            out:fly={{ y: -10, duration: 150 }}
            bind:this={dropdownElement}
        >
            {#each items as item}
                {#if item.separator}
                    <li class="px-3 py-1" role="separator" aria-hidden="true">
                        <div class="border-t border-input-border"></div>
                    </li>
                {:else}
                    <li
                        class="menu-item flex min-h-11 sm:min-h-9 items-center px-3 py-1.5 cursor-pointer hover:bg-menu-item-background-hover focus:bg-menu-item-background-focus transition-colors"
                        class:hover:text-red-500={item.danger}
                        class:focus:text-red-500={item.danger}
                        role="presentation"
                        onclick={(e) => handleItemClick(e, item as { text: string; value: any })}
                    >
                        {#if item.href}
                            <a href={item.href} class="flex w-full min-w-0 items-center rounded focus-visible:outline-2 focus-visible:outline-input-border-focus">
                                {#if item.icon}<i class="fa fa-{item.icon} mr-3 shrink-0" aria-hidden="true"></i>{/if}
                                <span class="min-w-0 break-words">{item.text}</span>
                            </a>
                        {:else}
                            {#if item.icon}
                                <i class="fa fa-{item.icon} mr-3 shrink-0"></i>
                            {/if}
                            <span class="min-w-0 break-words">{item.text}</span>
                        {/if}
                    </li>
                {/if}
            {/each}
        </ul>
    {/if}
</div>

<style>
</style>
