import { createContext, Fragment, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { dictionaries, type Messages } from '@/i18n';

/**
 * The languages Atrium speaks. The words live in src/i18n, one file per area,
 * English and Portuguese side by side; the Portuguese is typed against the
 * English, so a missing or misspelled key fails the typecheck.
 */
export type Locale = 'en' | 'pt';

export const LOCALES: { value: Locale; label: string; intl: string }[] = [
  { value: 'en', label: 'English', intl: 'en' },
  { value: 'pt', label: 'Português', intl: 'pt-BR' },
];

const STORAGE_KEY = 'atrium.locale';
/** The server reads the language from this cookie, for its errors, the reasons a message waits and its own pages. */
const COOKIE = 'atrium_locale';

const isLocale = (value: unknown): value is Locale => value === 'en' || value === 'pt';

/** The saved choice, or the first language the browser prefers that Atrium speaks. */
function detect(): Locale {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (isLocale(saved)) return saved;
  } catch {
    // Storage can be off (private windows, strict settings): fall through to the browser.
  }
  const preferred = navigator.languages?.length ? navigator.languages : [navigator.language];
  for (const tag of preferred) {
    const lang = tag?.toLowerCase().split('-')[0];
    if (isLocale(lang)) return lang;
  }
  return 'en';
}

/** Tells the server the language, before the first request goes out. */
function share(locale: Locale) {
  document.cookie = `${COOKIE}=${locale}; path=/; max-age=31536000; samesite=lax`;
}

let current: Locale = detect();
share(current);

/** The words for the current language, for code outside components (formatters, option lists). */
export const messages = (): Messages => dictionaries[current];

/** The current language as Intl wants it, for dates and numbers. */
export const intlLocale = (): string => LOCALES.find((l) => l.value === current)!.intl;

/** A date without the time, in the current language. */
export const formatDate = (iso: string | number | Date): string => new Date(iso).toLocaleDateString(intlLocale());

interface I18n {
  locale: Locale;
  setLocale: (locale: Locale) => void;
}

const I18nContext = createContext<I18n>({ locale: current, setLocale: () => {} });

/**
 * Holds the language and remounts everything under it when the language
 * changes, so text computed outside a component (a relative time, a purpose
 * label) is never left in the old language.
 */
export function I18nProvider({ children }: { children: ReactNode }) {
  const [locale, setLocaleState] = useState<Locale>(current);

  useEffect(() => {
    document.documentElement.lang = intlLocale();
  }, [locale]);

  const setLocale = useCallback((next: Locale) => {
    current = next;
    share(next);
    try {
      localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // Not saved: the choice still holds until the page is closed.
    }
    setLocaleState(next);
  }, []);

  const value = useMemo(() => ({ locale, setLocale }), [locale, setLocale]);
  return (
    <I18nContext.Provider value={value}>
      <Fragment key={locale}>{children}</Fragment>
    </I18nContext.Provider>
  );
}

/** The words for the current language. */
export function useT(): Messages {
  return dictionaries[useContext(I18nContext).locale];
}

/** The current language and a way to change it. */
export function useLocale(): I18n {
  return useContext(I18nContext);
}
