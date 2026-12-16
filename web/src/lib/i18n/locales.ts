type LocaleMessages = Record<string, unknown>;
type LocaleModule = { default: LocaleMessages };
type LocaleLoader = () => Promise<LocaleMessages>;

const localeModules = import.meta.glob<LocaleModule>("./locales/*.json");

const localeEntries = Object.entries(localeModules)
  .map(([path, loadModule]) => {
    const match = path.match(/\/([a-z]{2,5}(?:-[a-z]{2,4})?)\.json$/i);
    if (!match) return null;

    const [locale] = Intl.getCanonicalLocales(match[1]);
    const loader: LocaleLoader = async () => (await loadModule()).default;
    return [locale, loader] as const;
  })
  .filter((entry): entry is readonly [string, LocaleLoader] => entry !== null);

export const LOCALE_LOADERS: Record<string, LocaleLoader> = Object.fromEntries(
  localeEntries,
);

export const SUPPORTED_LOCALES = Object.keys(LOCALE_LOADERS).sort();
export type SupportedLocale = string;

export const defaultLocale: SupportedLocale = SUPPORTED_LOCALES.includes("en")
  ? "en"
  : (SUPPORTED_LOCALES[0] ?? "en");

export function matchLocale(raw: string | null | undefined): SupportedLocale | undefined {
  if (!raw) return undefined;
  try {
    const tag = new Intl.Locale(raw.trim().replaceAll("_", "-"));
    if (SUPPORTED_LOCALES.includes(tag.baseName)) return tag.baseName;
    // An explicit script takes precedence over the default for a region.
    if (tag.language === "zh" && tag.maximize().script === "Hant") return "zh-Hant";
    return SUPPORTED_LOCALES.includes(tag.language) ? tag.language : undefined;
  } catch {
    return undefined;
  }
}

export function normalizeLocale(raw: string | null | undefined): SupportedLocale {
  return matchLocale(raw?.split(";")[0]) ?? defaultLocale;
}
