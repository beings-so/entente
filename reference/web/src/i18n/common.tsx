import type { Role } from '@/lib/api';

/**
 * Words many pages share: buttons, kinds of party, relation and task states,
 * purposes, times. Page-specific words live in their own file next to this one.
 */

export const en = {
  actions: {
    save: 'Save',
    cancel: 'Cancel',
    close: 'Close',
    remove: 'Remove',
    copy: (what: string) => `Copy ${what}`,
    details: 'Details',
    hide: 'Hide',
  },
  errors: {
    generic: 'Something went wrong.',
    requestFailed: (status: number) => `Request failed (${status})`,
  },
  time: {
    never: 'never',
    justNow: 'just now',
    minutesAgo: (n: number) => `${n} min ago`,
    hoursAgo: (n: number) => `${n} h ago`,
    daysAgo: (n: number) => `${n} days ago`,
  },
  /** Kinds of party, capitalized as labels. */
  kinds: { person: 'Person', agent: 'Agent', org: 'Organization', team: 'Team' },
  roles: { owner: 'owner', admin: 'admin', member: 'member' },
  /** "an admin", "a member": a role inside a sentence. */
  roleWithArticle: (role: Role): string => (role === 'member' ? 'a member' : `an ${role}`),
  relationStates: {
    proposed: 'proposed',
    active: 'active',
    suspended: 'suspended',
    rejected: 'rejected',
    withdrawn: 'withdrawn',
    revoked: 'revoked',
    expired: 'expired',
  },
  relationActions: { accept: 'Accept', reject: 'Reject', withdraw: 'Withdraw', suspend: 'Suspend', resume: 'Resume', revoke: 'Revoke' },
  purposes: {
    ask: { label: 'Ask', hint: 'Questions and information' },
    availability: { label: 'Availability', hint: 'Free and busy times' },
    propose: { label: 'Propose', hint: 'Proposals that bind nobody yet: times, drafts, plans' },
    work: { label: 'Work', hint: 'Work handed back: research, summaries, documents' },
    notify: { label: 'Notify', hint: 'An update that asks for nothing' },
    authorize: { label: 'Authorize', hint: 'Approve or deny something the sender is about to do' },
    review: { label: 'Review', hint: 'Review work the sender hands in' },
    schedule: { label: 'Schedule', hint: 'Book, move or cancel in the calendar' },
    send: { label: 'Send', hint: 'Send e-mail, messages or posts in their name' },
    change: { label: 'Change', hint: 'Create, change or delete documents or data' },
    transact: { label: 'Transact', hint: 'Orders, payments, anything with money' },
  },
  /** A message with no purpose, where a purpose label would go. */
  messageWord: 'message',
  decisions: { approved: 'Approved', denied: 'Denied', changes_requested: 'Changes requested' },
  everydayRequests: 'everyday requests',
  nothing: 'nothing',
  askPresets: {
    everyday: { label: 'Everyday', description: 'Questions, availability, proposals, work and updates' },
    questions: { label: 'Questions only', description: 'Ask and notify' },
    scheduling: { label: 'Scheduling', description: 'Availability and proposed times' },
  },
  limits: {
    none: 'No limit',
    day5: 'Up to 5 a day',
    day20: 'Up to 20 a day',
    days30: 'For 30 days',
    days7: 'For 7 days',
  },
  platforms: { a2a: 'A2A agent', other: 'Other MCP client' },
  /** Data classes (spec 02, 2.3): what may leave each side of a relation. */
  dataClasses: {
    text: { label: 'Plain text', hint: 'Ordinary words, with nothing below in them.' },
    contact: { label: 'Contact details', hint: 'Names with e-mail addresses, phone numbers or addresses.' },
    'calendar.free_busy': { label: 'Free and busy times', hint: 'When someone is free or busy, without what or with whom.' },
    'calendar.details': { label: 'Calendar details', hint: 'Event titles, people, places and notes.' },
    documents: { label: 'Documents', hint: 'Files, or their contents.' },
    financial: { label: 'Financial data', hint: 'Amounts, accounts, invoices, prices agreed.' },
    location: { label: 'Location', hint: 'Where someone is or will be.' },
    health: { label: 'Health', hint: 'Anything about someone’s health.' },
    'pii.sensitive': { label: 'Sensitive personal data', hint: 'Identity numbers, beliefs, and other special categories of personal data.' },
  },
};
