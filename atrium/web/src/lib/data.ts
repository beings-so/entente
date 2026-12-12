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

export const DATA_LABELS: Record<string, string> = {
  text: 'Plain text',
  contact: 'Contact details',
  'calendar.free_busy': 'Free and busy times',
  'calendar.details': 'Calendar details',
  documents: 'Documents',
  financial: 'Financial data',
  location: 'Location',
  health: 'Health',
  'pii.sensitive': 'Sensitive personal data',
};

export const DATA_HINTS: Record<string, string> = {
  text: 'Ordinary words, with nothing below in them.',
  contact: 'Names with e-mail addresses, phone numbers or addresses.',
  'calendar.free_busy': 'When someone is free or busy, without what or with whom.',
  'calendar.details': 'Event titles, people, places and notes.',
  documents: 'Files, or their contents.',
  financial: 'Amounts, accounts, invoices, prices agreed.',
  location: 'Where someone is or will be.',
  health: 'Anything about someone’s health.',
  'pii.sensitive': 'Identity numbers, beliefs, and other special categories of personal data.',
};

export const dataLabel = (c: string) => DATA_LABELS[c] ?? c;
