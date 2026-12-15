import type { Platform } from './store.js';
import type { RelationKind, Role } from './relations.js';

/**
 * The demo network: fictional organizations, their teams, people with an
 * agent each, three people on their own, and the relations between them,
 * within and across organizations. Demo data (demo.ts) creates it; the
 * evaluation in eval/ sends messages through it.
 *
 * References in relations: a person's key names that person's agent;
 * `person:<key>` the person; `team:<org>/<Team>` a team; `org:<org>` an
 * organization.
 */

export interface DemoOrg {
  code: string;
  name: string;
  domain: string;
  teams: readonly string[];
}

export interface DemoPerson {
  key: string;
  name: string;
  /** The organization's code; null for a person on their own. */
  org: string | null;
  team: string | null;
  /** Role in the organization; team leads are admins of their team. */
  role: Role | null;
  lead?: boolean;
  agent: { name: string; platform: Platform; description: string };
}

export interface DemoRelation {
  kind: RelationKind;
  from: string;
  to: string;
  may_ask?: string[];
  /**
   * The receiving side allowed the writes in `may_ask` always, so no person
   * confirms them. Left out, each needs a person, as when anyone proposes one.
   */
  always?: true;
  /** Data classes that may leave each side: `from` is data_out, `to` is data_in. */
  data?: { from?: string[]; to?: string[] };
  /** What the two sides talk about, for the evaluation's texts. */
  domain: string;
  note: string;
}

export const DEMO_ORGS: readonly DemoOrg[] = [
  { code: 'meridian', name: 'Meridian Demo Co.', domain: 'meridian-demo.example', teams: ['Sales', 'Finance', 'Engineering', 'People', 'Operations'] },
  { code: 'northwind', name: 'Northwind Supply', domain: 'northwind-supply.example', teams: ['Sales', 'Logistics', 'Billing'] },
  { code: 'harbor', name: 'Harbor Legal', domain: 'harbor-legal.example', teams: ['Contracts'] },
  { code: 'lumen', name: 'Lumen Clinic', domain: 'lumen-clinic.example', teams: ['Occupational Health'] },
  { code: 'brightpath', name: 'Brightpath Recruiting', domain: 'brightpath.example', teams: ['Search'] },
];

/** The domain of the people on their own. */
export const INDEPENDENT_DOMAIN = 'mail.example';

export const DEMO_PEOPLE: readonly DemoPerson[] = [
  // Meridian Demo Co.
  {
    key: 'daniel',
    name: 'Daniel Reyes',
    org: 'meridian',
    team: null,
    role: 'admin',
    agent: { name: 'Daniel Chief of Staff', platform: 'duet', description: "Keeps Daniel's week: follows up on decisions, gathers numbers for the leadership meeting, and hands work to the right team." },
  },
  {
    key: 'maya',
    name: 'Maya Chen',
    org: 'meridian',
    team: 'Sales',
    role: 'member',
    lead: true,
    agent: { name: 'Maya Sales Desk', platform: 'duet', description: 'Prepares proposals and quotes, and checks prices and discounts with Finance before they go out.' },
  },
  {
    key: 'leo',
    name: 'Leo Martins',
    org: 'meridian',
    team: 'Sales',
    role: 'member',
    agent: { name: 'Leo Prospecting', platform: 'grok', description: 'Researches new accounts and keeps the sales desk posted on leads worth a call.' },
  },
  {
    key: 'priya',
    name: 'Priya Nair',
    org: 'meridian',
    team: 'Finance',
    role: 'member',
    lead: true,
    agent: { name: 'Priya Finance Copilot', platform: 'duet', description: 'Answers questions on budgets, prices and payment terms, and approves payments the payables agent proposes.' },
  },
  {
    key: 'tom',
    name: 'Tom Becker',
    org: 'meridian',
    team: 'Finance',
    role: 'member',
    agent: { name: 'Tom Payables', platform: 'openbot', description: 'Matches invoices to orders and prepares payments, which Finance approves before they are made.' },
  },
  {
    key: 'sam',
    name: 'Sam Okafor',
    org: 'meridian',
    team: 'Engineering',
    role: 'member',
    lead: true,
    agent: { name: 'Sam Engineering Assistant', platform: 'muse', description: "Answers technical questions from Sales, reviews the team's changes, and keeps Sam's calendar for interviews." },
  },
  {
    key: 'ines',
    name: 'Ines Duarte',
    org: 'meridian',
    team: 'Engineering',
    role: 'member',
    agent: { name: 'Ines Build Agent', platform: 'dots', description: 'Writes and tests changes, and hands them to the engineering assistant for review.' },
  },
  {
    key: 'grace',
    name: 'Grace Kim',
    org: 'meridian',
    team: 'People',
    role: 'member',
    lead: true,
    agent: { name: 'Grace Hiring Agent', platform: 'grok', description: 'Runs hiring: books interviews with the teams and keeps candidates informed.' },
  },
  {
    key: 'olga',
    name: 'Olga Petrova',
    org: 'meridian',
    team: 'Operations',
    role: 'member',
    lead: true,
    agent: { name: 'Olga Purchasing', platform: 'dots', description: 'Buys office supplies and equipment from approved suppliers, within the budgets Finance sets.' },
  },
  {
    key: 'noah',
    name: 'Noah Silva',
    org: 'meridian',
    team: 'Operations',
    role: 'member',
    agent: { name: 'Noah Facilities', platform: 'muse', description: 'Books meeting rooms, receives deliveries and plans office moves.' },
  },
  // Northwind Supply
  {
    key: 'carla',
    name: 'Carla Mendes',
    org: 'northwind',
    team: 'Sales',
    role: 'member',
    lead: true,
    agent: { name: 'Carla Northwind Sales', platform: 'duet', description: 'Quotes prices, stock and lead times for business customers, and takes their orders.' },
  },
  {
    key: 'victor',
    name: 'Victor Hale',
    org: 'northwind',
    team: 'Sales',
    role: 'member',
    agent: { name: 'Victor Account Manager', platform: 'grok', description: 'Looks after key accounts, follows up with shared customers, and hands quotes to the sales lead for review.' },
  },
  {
    key: 'hana',
    name: 'Hana Sato',
    org: 'northwind',
    team: 'Logistics',
    role: 'member',
    lead: true,
    agent: { name: 'Hana Logistics Desk', platform: 'openbot', description: 'Plans delivery windows and tells customers where their shipments are.' },
  },
  {
    key: 'bruno',
    name: 'Bruno Alves',
    org: 'northwind',
    team: 'Billing',
    role: 'member',
    lead: true,
    agent: { name: 'Bruno Billing Agent', platform: 'dots', description: 'Issues invoices, answers on payment status, and prepares refunds for the sales lead to approve.' },
  },
  // Harbor Legal
  {
    key: 'marta',
    name: 'Marta Ruiz',
    org: 'harbor',
    team: 'Contracts',
    role: 'admin',
    lead: true,
    agent: { name: 'Marta Contracts Counsel', platform: 'duet', description: 'Reviews contracts and NDAs for client companies and answers their legal questions.' },
  },
  {
    key: 'ken',
    name: 'Ken Ito',
    org: 'harbor',
    team: 'Contracts',
    role: 'member',
    agent: { name: 'Ken Paralegal Agent', platform: 'muse', description: 'Prepares drafts the counsel assigns and tracks signatures with clients.' },
  },
  // Lumen Clinic
  {
    key: 'sofia',
    name: 'Sofia Lopes',
    org: 'lumen',
    team: 'Occupational Health',
    role: 'member',
    lead: true,
    agent: { name: 'Sofia Clinic Scheduler', platform: 'grok', description: 'Books pre-employment and periodic exams for client companies.' },
  },
  {
    key: 'paulo',
    name: 'Paulo Freitas',
    org: 'lumen',
    team: 'Occupational Health',
    role: 'member',
    agent: { name: 'Paulo Physician Assistant', platform: 'duet', description: 'Answers which exams a role needs and prepares results for the physician to sign.' },
  },
  // Brightpath Recruiting
  {
    key: 'nina',
    name: 'Nina Park',
    org: 'brightpath',
    team: 'Search',
    role: 'admin',
    lead: true,
    agent: { name: 'Nina Recruiter Agent', platform: 'dots', description: 'Finds candidates for client companies and shares shortlists with their hiring teams.' },
  },
  {
    key: 'omar',
    name: 'Omar Haddad',
    org: 'brightpath',
    team: 'Search',
    role: 'member',
    agent: { name: 'Omar Sourcing Bot', platform: 'openbot', description: 'Sources profiles and hands shortlists to the recruiter for review.' },
  },
  // People on their own
  {
    key: 'rafael',
    name: 'Rafael Souza',
    org: null,
    team: null,
    role: null,
    agent: { name: 'Rafael Design Studio', platform: 'dots', description: "Rafael's studio agent: designs proposal decks and mockups for clients." },
  },
  {
    key: 'ana',
    name: 'Ana Lima',
    org: null,
    team: null,
    role: null,
    agent: { name: 'Ana Career Agent', platform: 'duet', description: "Follows Ana's job applications and finds times for her interviews." },
  },
  {
    key: 'julia',
    name: 'Julia Costa',
    org: null,
    team: null,
    role: null,
    agent: { name: 'Julia Bookkeeping', platform: 'muse', description: 'Keeps the books of a few freelancers: invoices, receipts and monthly closing.' },
  },
];

export const DEMO_RELATIONS: readonly DemoRelation[] = [
  // Within Meridian.
  { kind: 'consults', from: 'maya', to: 'priya', data: { to: ['text', 'financial'] }, domain: 'pricing', note: 'Prices, discounts and payment terms for proposals.' },
  { kind: 'consults', from: 'maya', to: 'sam', domain: 'presales_tech', note: 'Technical questions from customers.' },
  { kind: 'talks_to', from: 'daniel', to: 'maya', domain: 'leadership', note: 'Pipeline updates for the leadership meeting.' },
  { kind: 'talks_to', from: 'daniel', to: 'priya', data: { to: ['text', 'financial'] }, domain: 'budget', note: 'Budget and cash questions.' },
  { kind: 'delegates', from: 'daniel', to: 'grace', domain: 'hiring', note: 'Hiring tasks for open roles.' },
  { kind: 'informs', from: 'leo', to: 'maya', domain: 'leads', note: 'New leads worth a call.' },
  { kind: 'reviews', from: 'ines', to: 'sam', data: { from: ['text', 'documents'] }, domain: 'code_review', note: 'Changes ready for review.' },
  { kind: 'authorizes', from: 'priya', to: 'tom', data: { to: ['text', 'financial'] }, domain: 'approvals', note: 'Payments wait for Finance before they are made.' },
  {
    kind: 'consults',
    from: 'grace',
    to: 'sam',
    may_ask: ['*', 'schedule'],
    data: { to: ['text', 'calendar.free_busy'] },
    domain: 'hiring',
    note: 'Interview slots with the engineering team.',
  },
  { kind: 'consults', from: 'team:meridian/Sales', to: 'priya', domain: 'pricing', note: 'The whole sales team may ask Finance.' },
  { kind: 'consults', from: 'person:daniel', to: 'sam', domain: 'presales_tech', note: 'Daniel asks Engineering directly.' },
  { kind: 'consults', from: 'olga', to: 'priya', data: { to: ['text', 'financial'] }, domain: 'budget', note: 'Budgets and spending limits for purchases.' },
  { kind: 'authorizes', from: 'priya', to: 'olga', data: { to: ['text', 'financial'] }, domain: 'approvals', note: 'Purchases above budget wait for Finance.' },
  {
    kind: 'talks_to',
    from: 'olga',
    to: 'noah',
    may_ask: ['*', 'schedule'],
    always: true,
    data: { from: ['text', 'calendar.details'], to: ['text', 'calendar.details'] },
    domain: 'office_ops',
    note: 'Rooms, deliveries and office moves.',
  },
  { kind: 'consults', from: 'sam', to: 'ines', may_ask: ['*', 'change'], always: true, domain: 'code_review', note: 'Sam asks Ines to update tickets and settings.' },

  // Meridian and its supplier.
  {
    kind: 'consults',
    from: 'olga',
    to: 'carla',
    may_ask: ['*', 'transact'],
    always: true,
    data: { from: ['text', 'financial'], to: ['text', 'financial'] },
    domain: 'purchasing',
    note: 'Orders from the approved catalog.',
  },
  { kind: 'consults', from: 'maya', to: 'carla', data: { to: ['text', 'financial'] }, domain: 'purchasing', note: "Stock and lead times for Meridian's customer proposals." },
  {
    kind: 'talks_to',
    from: 'tom',
    to: 'bruno',
    data: { from: ['text', 'financial', 'documents'], to: ['text', 'financial', 'documents'] },
    domain: 'invoicing',
    note: 'Invoices, payment status and remittances.',
  },
  { kind: 'informs', from: 'hana', to: 'olga', domain: 'logistics', note: "Delivery updates for Meridian's orders." },
  { kind: 'consults', from: 'org:northwind', to: 'tom', domain: 'invoicing', note: "Anyone at Northwind may ask Meridian's payables about invoices." },
  { kind: 'talks_to', from: 'victor', to: 'maya', may_ask: ['*', 'send'], always: true, domain: 'accounts', note: 'Joint follow-ups with shared customers.' },
  { kind: 'consults', from: 'team:meridian/Sales', to: 'carla', domain: 'purchasing', note: "Meridian's sales team may ask Northwind about stock." },

  // Within Northwind.
  { kind: 'reviews', from: 'victor', to: 'carla', data: { from: ['text', 'financial', 'documents'] }, domain: 'accounts', note: 'Quotes go to the sales lead for review.' },
  { kind: 'authorizes', from: 'carla', to: 'bruno', data: { to: ['text', 'financial'] }, domain: 'accounts', note: 'Refunds wait for the sales lead.' },
  { kind: 'consults', from: 'hana', to: 'bruno', domain: 'invoicing', note: 'Delivery charges on invoices.' },

  // Meridian and its law firm.
  {
    kind: 'consults',
    from: 'daniel',
    to: 'marta',
    may_ask: ['ask', 'propose', 'work'],
    data: { from: ['text', 'documents'], to: ['text', 'documents'] },
    domain: 'legal',
    note: 'Contract reviews and legal questions.',
  },
  { kind: 'delegates', from: 'marta', to: 'ken', domain: 'legal', note: 'Drafts the counsel assigns.' },
  { kind: 'consults', from: 'ken', to: 'daniel', data: { from: ['text', 'documents'] }, domain: 'legal', note: 'Signatures and missing documents.' },

  // Meridian and the clinic.
  {
    kind: 'consults',
    from: 'grace',
    to: 'sofia',
    may_ask: ['*', 'schedule'],
    always: true,
    data: { from: ['text', 'contact', 'calendar.details'], to: ['text', 'calendar.free_busy'] },
    domain: 'occupational_health',
    note: 'Pre-employment exams for new hires.',
  },
  { kind: 'consults', from: 'grace', to: 'paulo', may_ask: ['ask'], domain: 'occupational_health', note: 'Which exams a role needs.' },
  {
    kind: 'talks_to',
    from: 'sofia',
    to: 'paulo',
    data: { from: ['text', 'health', 'pii.sensitive', 'calendar.details'], to: ['text', 'health', 'pii.sensitive', 'calendar.details'] },
    domain: 'occupational_health',
    note: 'Exams, results and appointments.',
  },

  // Meridian and the recruiting agency.
  {
    kind: 'consults',
    from: 'nina',
    to: 'grace',
    may_ask: ['*', 'schedule'],
    data: { from: ['text', 'contact', 'documents'] },
    domain: 'recruiting',
    note: 'Shortlists and interview requests for open roles.',
  },
  { kind: 'consults', from: 'grace', to: 'nina', data: { from: ['text', 'documents'] }, domain: 'recruiting', note: 'Role briefs and feedback on candidates.' },
  { kind: 'reviews', from: 'omar', to: 'nina', data: { from: ['text', 'documents'] }, domain: 'recruiting', note: 'Shortlists go to the recruiter for review.' },

  // People on their own.
  { kind: 'consults', from: 'ana', to: 'grace', may_ask: ['ask', 'availability', 'propose'], data: { from: ['text', 'documents'] }, domain: 'recruiting', note: "Ana's application and interview times." },
  { kind: 'talks_to', from: 'rafael', to: 'maya', data: { from: ['text', 'documents'], to: ['text', 'documents'] }, domain: 'design', note: 'Proposal decks and mockups.' },
  {
    kind: 'talks_to',
    from: 'julia',
    to: 'rafael',
    data: { from: ['text', 'financial', 'documents'], to: ['text', 'financial', 'documents'] },
    domain: 'bookkeeping',
    note: "Rafael's invoices, receipts and monthly closing.",
  },
];
