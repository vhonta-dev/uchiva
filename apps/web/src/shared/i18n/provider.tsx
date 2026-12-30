import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import { IntlProvider } from "react-intl";
import {
  isSupportedLocale,
  type LocalePreference,
  resolveBrowserLocale,
  resolveEffectiveLocale,
  type SupportedLocale,
} from "./languages";
import cs from "./messages/cs.json";
import de from "./messages/de.json";
import en from "./messages/en.json";
import es from "./messages/es.json";
import fr from "./messages/fr.json";
import pl from "./messages/pl.json";
import sk from "./messages/sk.json";
import uk from "./messages/uk.json";
import {
  LOCALE_STORAGE_KEY,
  persistLocalePreference,
  readLocalePreferenceFromDb,
  readLocalePreferenceSync,
} from "./storage";

export const MESSAGES: Record<SupportedLocale, Record<string, string>> = {
  en,
  uk,
  cs,
  sk,
  pl,
  de,
  fr,
  es,
};

interface LocaleContextValue {
  locale: SupportedLocale;
  preference: LocalePreference;
  browserLocale: SupportedLocale;
  setPreference: (next: LocalePreference) => void;
}

const LocaleContext = createContext<LocaleContextValue | null>(null);

export function I18nProvider({
  children,
  titleKey = "app.title",
}: {
  children: ReactNode;
  titleKey?: "app.title" | "app.title.deletion";
}) {
  const [preference, setPreferenceState] = useState<LocalePreference>(
    readLocalePreferenceSync,
  );
  const [browserLocale, setBrowserLocale] = useState<SupportedLocale>(() =>
    resolveBrowserLocale(),
  );

  useEffect(() => {
    let active = true;
    void readLocalePreferenceFromDb().then((stored) => {
      if (!active || stored === undefined) return;
      setPreferenceState(stored);
      try {
        if (stored) localStorage.setItem(LOCALE_STORAGE_KEY, stored);
        else localStorage.removeItem(LOCALE_STORAGE_KEY);
      } catch {
        // Ignore storage write errors in restricted browsing contexts.
      }
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    function onStorage(event: StorageEvent) {
      if (event.key !== LOCALE_STORAGE_KEY) return;
      setPreferenceState(
        isSupportedLocale(event.newValue) ? event.newValue : null,
      );
    }
    function onLanguageChange() {
      setBrowserLocale(resolveBrowserLocale());
    }
    window.addEventListener("storage", onStorage);
    window.addEventListener("languagechange", onLanguageChange);
    return () => {
      window.removeEventListener("storage", onStorage);
      window.removeEventListener("languagechange", onLanguageChange);
    };
  }, []);

  const setPreference = useCallback((next: LocalePreference) => {
    setPreferenceState(next);
    void persistLocalePreference(next);
  }, []);

  const locale = resolveEffectiveLocale(preference, [browserLocale]);
  const messages = MESSAGES[locale] ?? MESSAGES.en;

  useEffect(() => {
    document.documentElement.lang = locale;
    document.title = messages[titleKey] ?? MESSAGES.en[titleKey] ?? "Uchiva";
  }, [locale, messages, titleKey]);

  const value = useMemo<LocaleContextValue>(
    () => ({ locale, preference, browserLocale, setPreference }),
    [locale, preference, browserLocale, setPreference],
  );

  return (
    <LocaleContext.Provider value={value}>
      <IntlProvider
        locale={locale}
        defaultLocale="en"
        messages={messages}
        onError={() => undefined}
      >
        {children}
      </IntlProvider>
    </LocaleContext.Provider>
  );
}

export function useLocale() {
  const context = useContext(LocaleContext);
  if (!context) {
    throw new Error("useLocale must be used inside I18nProvider");
  }
  return context;
}
