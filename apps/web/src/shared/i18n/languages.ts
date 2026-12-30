export const SUPPORTED_LOCALES = [
  "en",
  "uk",
  "cs",
  "sk",
  "pl",
  "de",
  "fr",
  "es",
] as const;

export type SupportedLocale = (typeof SUPPORTED_LOCALES)[number];
export type LocalePreference = SupportedLocale | null;

export interface LanguageOption {
  readonly code: SupportedLocale;
  readonly nativeName: string;
  readonly region: string;
  readonly shortCode: string;
}

const DEFAULT_LANGUAGE: LanguageOption = {
  code: "en",
  nativeName: "English",
  region: "GB",
  shortCode: "EN",
};

export const LANGUAGE_OPTIONS: readonly LanguageOption[] = [
  DEFAULT_LANGUAGE,
  { code: "uk", nativeName: "Українська", region: "UA", shortCode: "UK" },
  { code: "cs", nativeName: "Čeština", region: "CZ", shortCode: "CS" },
  { code: "sk", nativeName: "Slovenčina", region: "SK", shortCode: "SK" },
  { code: "pl", nativeName: "Polski", region: "PL", shortCode: "PL" },
  { code: "de", nativeName: "Deutsch", region: "DE", shortCode: "DE" },
  { code: "fr", nativeName: "Français", region: "FR", shortCode: "FR" },
  { code: "es", nativeName: "Español", region: "ES", shortCode: "ES" },
] as const;

const supportedSet = new Set<string>(SUPPORTED_LOCALES);

export function isSupportedLocale(value: unknown): value is SupportedLocale {
  return typeof value === "string" && supportedSet.has(value);
}

export function matchSupportedLocale(tag: string): SupportedLocale | null {
  const normalized = tag.trim().toLowerCase().replaceAll("_", "-");
  if (!normalized) return null;
  if (isSupportedLocale(normalized)) return normalized;
  const primary = normalized.split("-")[0];
  if (primary && isSupportedLocale(primary)) return primary;
  return null;
}

export function resolveBrowserLocale(
  languages?: readonly string[],
): SupportedLocale {
  const candidates =
    languages ??
    (typeof navigator !== "undefined"
      ? navigator.languages?.length
        ? navigator.languages
        : navigator.language
          ? [navigator.language]
          : []
      : []);
  for (const tag of candidates) {
    const matched = matchSupportedLocale(tag);
    if (matched) return matched;
  }
  return "en";
}

export function resolveEffectiveLocale(
  preference: LocalePreference,
  browserLanguages?: readonly string[],
): SupportedLocale {
  return preference ?? resolveBrowserLocale(browserLanguages);
}

export function languageOption(code: SupportedLocale): LanguageOption {
  return (
    LANGUAGE_OPTIONS.find((item) => item.code === code) ?? DEFAULT_LANGUAGE
  );
}
