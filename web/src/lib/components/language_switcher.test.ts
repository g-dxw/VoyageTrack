import { DomUtils, parseDocument } from "htmlparser2";
import { render } from "svelte/server";
import { addMessages, init, locale } from "svelte-i18n";
import { beforeAll, describe, expect, it } from "vitest";
import { SUPPORTED_LOCALES } from "#lib/i18n/locales.ts";
import LanguageSwitcher from "./language_switcher.svelte";

beforeAll(() => {
    addMessages("zh", { language: "语言", "more-languages": "其他语言" });
    addMessages("en", { language: "Language", "more-languages": "Other languages" });
    init({ fallbackLocale: "en", initialLocale: "zh" });
});

function renderSelect() {
    const document = parseDocument(render(LanguageSwitcher).body);
    const [select] = DomUtils.getElementsByTagName("select", document);
    const options = DomUtils.getElementsByTagName("option", select).map((option) => ({
        value: option.attribs.value,
        lang: option.attribs.lang,
        text: DomUtils.textContent(option),
        selected: "selected" in option.attribs,
    }));
    return { select, options, icons: DomUtils.getElementsByTagName("svg", document) };
}

describe("header language switcher", () => {
    it("prioritizes both Chinese scripts, English and Japanese before the other languages", () => {
        locale.set("zh");
        const { select, options, icons } = renderSelect();

        expect(select.attribs).toMatchObject({ name: "language", "aria-label": "语言" });
        expect(icons).not.toHaveLength(0);
        for (const icon of icons) expect(icon.attribs["aria-hidden"]).toBe("true");
        expect(options.slice(0, 4)).toEqual([
            { value: "zh", lang: "zh", text: "简体中文", selected: true },
            { value: "zh-Hant", lang: "zh-Hant", text: "繁體中文", selected: false },
            { value: "en", lang: "en", text: "English", selected: false },
            { value: "ja", lang: "ja", text: "日本語", selected: false },
        ]);
        expect(DomUtils.getElementsByTagName("optgroup", select)[0].attribs.label).toBe("其他语言");
    });

    it("preserves every supported language using native-language display names", () => {
        const { options } = renderSelect();
        const values = options.map((option) => option.value);

        expect(values).toHaveLength(SUPPORTED_LOCALES.length);
        expect(new Set(values)).toEqual(new Set(SUPPORTED_LOCALES));
        expect(options.find((option) => option.lang === "de")?.text).toBe("Deutsch");
        expect(options.find((option) => option.lang === "fr")?.text).toBe("français");
    });

    it("reflects the active locale in both selection and the accessible label", () => {
        locale.set("en");
        const { select, options } = renderSelect();

        expect(select.attribs["aria-label"]).toBe("Language");
        expect(options.filter((option) => option.selected)).toEqual([
            { value: "en", lang: "en", text: "English", selected: true },
        ]);
    });
});
