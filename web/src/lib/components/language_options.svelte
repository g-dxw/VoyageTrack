<script lang="ts">
    import { _ } from "svelte-i18n";
    import { SUPPORTED_LOCALES } from "#lib/i18n/locales.ts";
    import * as NativeSelect from "./ui/native-select/index.ts";

    const primary = [
        { code: "zh", name: "简体中文" },
        { code: "zh-Hant", name: "繁體中文" },
        { code: "en", name: "English" },
        { code: "ja", name: "日本語" },
    ];
    const others = SUPPORTED_LOCALES
        .filter((code) => !primary.some((item) => item.code === code))
        .map((code) => ({
            code,
            name: code === "eu" ? "Euskara" : new Intl.DisplayNames([code], { type: "language" }).of(code) ?? code,
        }));
</script>

{#each primary as item (item.code)}
    <NativeSelect.Option value={item.code} lang={item.code}>{item.name}</NativeSelect.Option>
{/each}
<NativeSelect.OptGroup label={$_("more-languages")}>
    {#each others as item (item.code)}
        <NativeSelect.Option value={item.code} lang={item.code}>{item.name}</NativeSelect.Option>
    {/each}
</NativeSelect.OptGroup>
