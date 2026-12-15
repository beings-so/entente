import { en, type Messages } from '@/i18n';

/**
 * The words of the app. They live in src/i18n, one file per area, in English.
 * Pages read them through useT(), and code outside components through
 * messages(), so a translation is one more object of type Messages returned
 * here.
 */

/** The words, for code outside components (formatters, option lists). */
export const messages = (): Messages => en;

/** The language as Intl wants it, for dates and numbers. */
export const intlLocale = (): string => 'en';

/** A date without the time. */
export const formatDate = (iso: string | number | Date): string => new Date(iso).toLocaleDateString(intlLocale());

/** The words, for components. */
export function useT(): Messages {
  return en;
}
