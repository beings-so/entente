import { messages } from './i18n';

/**
 * Data classes (spec 02, 2.3): what may leave each side of a relation.
 * `credentials` never may, so it is not offered.
 */
export const DATA_CLASSES = [
  'text',
  'contact',
  'calendar.free_busy',
  'calendar.details',
  'documents',
  'financial',
  'location',
  'health',
  'pii.sensitive',
] as const;

type Known = (typeof DATA_CLASSES)[number];
const known = (c: string): c is Known => (DATA_CLASSES as readonly string[]).includes(c);

/** A data class's name, such as "Contact details", in the current language. */
export const dataLabel = (c: string): string => (known(c) ? messages().common.dataClasses[c].label : c);

/** What a data class covers, in a short sentence. */
export const dataHint = (c: string): string | undefined => (known(c) ? messages().common.dataClasses[c].hint : undefined);
