<script lang="ts">
    import { _ } from "svelte-i18n";
    import * as NativeSelect from "#lib/components/ui/native-select/index.ts";
    import type { PlazaRegion } from "./plaza_query";

    let { regions, selected }: { regions: PlazaRegion[] | null; selected: PlazaRegion } = $props();
    let province = $derived(selected.province);
    let city = $derived(selected.city);
    let district = $derived(selected.district);

    // Keep a bookmarked choice visible even when its last route has been withdrawn.
    function choices(rows: PlazaRegion[], key: keyof PlazaRegion, current: string) {
        return [...new Set([...rows.map(row => row[key]), current].filter(Boolean))]
            .sort((a, b) => a.localeCompare(b, "zh-CN"));
    }
    const provinces = $derived(choices(regions ?? [], "province", province));
    const local = $derived((regions ?? []).filter(row => !province || row.province === province));
    const cities = $derived(choices(local, "city", city));
    const municipality = $derived(!!province && cities.length === 1 && cities[0] === province);
    const districts = $derived(choices(local.filter(row => municipality || (city && row.city === city)), "district", district));

    function changeProvince(value: string) {
        province = value;
        city = "";
        district = "";
    }
    function changeCity(value: string) {
        city = value;
        district = "";
        // A reader can also choose a city first without knowing its province.
        if (!province && city) {
            const parents = choices(local.filter(row => row.city === city), "province", "");
            if (parents.length === 1) province = parents[0];
        }
    }
</script>

<fieldset class="min-w-0 space-y-2">
    <legend class="text-sm font-medium">{$_("plaza-region")}</legend>
    {#if regions === null}
        <p class="text-xs text-muted-foreground">{$_("plaza-region-unavailable")}</p>
    {:else}
        <p class="text-xs text-muted-foreground">{$_("plaza-region-hint")}</p>
    {/if}
    <NativeSelect.Root class="w-full [&>select]:h-9" id="trail-province" name="province" aria-label={$_("plaza-province")}
        value={province} disabled={!provinces.length} onchange={event => changeProvince(event.currentTarget.value)}>
        <NativeSelect.Option value="">{$_("plaza-all-provinces")}</NativeSelect.Option>
        {#each provinces as name}<NativeSelect.Option value={name}>{name}</NativeSelect.Option>{/each}
    </NativeSelect.Root>
    {#if !municipality}
        <NativeSelect.Root class="w-full [&>select]:h-9" id="trail-city" name="city" aria-label={$_("plaza-city")}
            value={city} disabled={!cities.length} onchange={event => changeCity(event.currentTarget.value)}>
            <NativeSelect.Option value="">{$_("plaza-all-cities")}</NativeSelect.Option>
            {#each cities as name}<NativeSelect.Option value={name}>{name}</NativeSelect.Option>{/each}
        </NativeSelect.Root>
    {/if}
    <NativeSelect.Root class="w-full [&>select]:h-9" id="trail-district" name="district" aria-label={$_("plaza-district")}
        bind:value={district} disabled={!districts.length}>
        <NativeSelect.Option value="">{$_("plaza-all-districts")}</NativeSelect.Option>
        {#each districts as name}<NativeSelect.Option value={name}>{name}</NativeSelect.Option>{/each}
    </NativeSelect.Root>
</fieldset>
