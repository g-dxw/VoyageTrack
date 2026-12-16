<script lang="ts">
    import { _ } from "svelte-i18n";
    import ChevronLeft from "@lucide/svelte/icons/chevron-left";
    import ChevronRight from "@lucide/svelte/icons/chevron-right";
    import * as Pagination from "#lib/components/ui/pagination/index.ts";

    interface Props {
        page: number;
        totalPages: number;
        perPage: number;
        label?: string;
        onpagination?: (page: number, perPage: number) => void;
    }

    let { page, totalPages, perPage, label, onpagination }: Props = $props();
</script>

{#if totalPages > 1}
    <Pagination.Root
        aria-label={label ?? $_("operations-pagination")}
        count={totalPages * perPage}
        {perPage}
        {page}
        onPageChange={(next) => onpagination?.(next, perPage)}
        class="@container items-center gap-1"
    >
        {#snippet children({ pages, currentPage })}
            <Pagination.PrevButton aria-label={$_("previous-page")}><ChevronLeft /></Pagination.PrevButton>
            <span class="text-sm text-muted-foreground @sm:hidden">
                {$_("operations-page-count", { values: { page: currentPage, pages: totalPages } })}
            </span>
            <Pagination.Content class="hidden @sm:flex">
                {#each pages as item (item.key)}
                    <Pagination.Item>
                        {#if item.type === "ellipsis"}
                            <Pagination.Ellipsis />
                        {:else}
                            <Pagination.Link page={item} isActive={currentPage === item.value} />
                        {/if}
                    </Pagination.Item>
                {/each}
            </Pagination.Content>
            <Pagination.NextButton aria-label={$_("next-page")}><ChevronRight /></Pagination.NextButton>
        {/snippet}
    </Pagination.Root>
{/if}
