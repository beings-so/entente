import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { Bot, Building2, Info, KeyRound, LayoutGrid, ListFilter, Tag, UserRound, Users, Workflow, type LucideIcon } from 'lucide-react';
import { Input } from '@/components/arc/input/input';
import { FilterToolbar, type FilterChip, type FilterField } from '@/components/arc/filter-toolbar/filter-toolbar';
import { Select } from '@/components/arc/select/select';
import { Button } from '@/components/arc/button/button';
import { DropdownMenu } from '@/components/arc/dropdown-menu/dropdown-menu';
import { Alert } from '@/components/arc/alert/alert';
import { Badge } from '@/components/arc/badge/badge';
import { EmptyState } from '@/components/arc/empty-state/empty-state';
import { Skeleton } from '@/components/arc/skeleton/skeleton';
import { SortableDataTable, type DataColumn } from '@/components/arc/sortable-data-table/sortable-data-table';
import { Dialog, DialogContent } from '@/components/arc/dialog/dialog';
import { RadioCards } from '@/components/arc/radio-cards/radio-cards';
import { Textarea } from '@/components/arc/textarea/textarea';
import type { Messages } from '@/i18n';
import {
  api,
  errorText,
  platformLabel,
  type AgentSummary,
  type DirectoryAgent,
  type DirectoryOrg,
  type Group,
  type PartyInfo,
  type Routine,
  type SharedRoutine,
} from '@/lib/api';
import { useT } from '@/lib/i18n';
import { useSession } from '@/lib/me';
import { Link, navigate, useLocation } from '@/lib/router';
import { IconButton, PageHeader, PartyChip, PlatformBadge, StateBadge, ToolSearch } from './shared';
import { NewAgentDialog } from './AgentsPage';
import { NewRoutineDialog } from './RoutinesPage';
import { AskPresetField, PurposeBadge, presetAsks } from './purpose-parts';
import { OrgProfileView } from './OrgProfile';
import { DemoSection } from './DemoSection';

/** What the directory filters by. Each facet keeps what it describes and drops the rest: a platform shows agents only. */
const FACETS = ['show', 'whose', 'access', 'platform', 'topic'] as const;
type Facet = (typeof FACETS)[number];
/** A routine the person runs, or one someone shared with them. */
type DirectoryRoutine = { id: string; name: string; description: string | null; enabled: boolean; mine: boolean; owner: PartyInfo | null };
type Entry =
  | { type: 'org'; org: DirectoryOrg & { role?: Group['role'] } }
  | { type: 'team'; team: Group }
  | { type: 'agent'; agent: DirectoryAgent }
  | { type: 'routine'; routine: DirectoryRoutine };

/** Topics match whatever their case or accents, as find_orgs does. */
const fold = (text: string): string => text.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();

/** Whether a row is the person's own: an organization they are in, or their team, agent or routine. */
function isYours(entry: Entry): boolean {
  switch (entry.type) {
    case 'org':
      return entry.org.member;
    case 'team':
      return true;
    case 'agent':
      return entry.agent.mine;
    case 'routine':
      return entry.routine.mine;
  }
}

function matches(entry: Entry, facet: Facet, value: string): boolean {
  switch (facet) {
    case 'show':
      if (value === 'agents') return entry.type === 'agent';
      if (value === 'routines') return entry.type === 'routine';
      return entry.type === 'org' || entry.type === 'team';
    case 'whose':
      return value === 'yours' ? isYours(entry) : !isYours(entry);
    case 'access': {
      if (entry.type !== 'agent' || entry.agent.mine) return false;
      const { can_message, relation } = entry.agent;
      if (value === 'can_message') return can_message;
      if (value === 'waiting') return relation?.state === 'proposed';
      return !can_message && !relation;
    }
    case 'platform':
      return entry.type === 'agent' && entry.agent.platform === value;
    case 'topic':
      return entry.type === 'org' && entry.org.profile.topics.some((topic) => fold(topic) === fold(value));
  }
}

/** Replaces the directory's search or filters in the address, so a reload or a link keeps them. */
function setParams(change: Partial<Record<Facet | 'q', string | null>>) {
  const next = new URLSearchParams(window.location.search);
  for (const [key, value] of Object.entries(change)) {
    if (value) next.set(key, value);
    else next.delete(key);
  }
  const query = next.toString();
  navigate(`/directory${query ? `?${query}` : ''}`, true);
}

/** The values a facet offers, from what the person can see: platforms of the agents, topics of the organizations. */
function facetOptions(facet: Facet, f: Messages['conversations']['directory']['filters'], orgs: DirectoryOrg[], agents: DirectoryAgent[]) {
  switch (facet) {
    case 'show':
      return [
        { value: 'orgs', label: f.show.orgs },
        { value: 'agents', label: f.show.agents },
        { value: 'routines', label: f.show.routines },
      ];
    case 'whose':
      return [
        { value: 'yours', label: f.whose.yours },
        { value: 'others', label: f.whose.others },
      ];
    case 'access':
      return [
        { value: 'can_message', label: f.access.canMessage },
        { value: 'waiting', label: f.access.waiting },
        { value: 'none', label: f.access.none },
      ];
    case 'platform': {
      const platforms = [...new Set(agents.flatMap((a) => (a.platform ? [a.platform] : [])))];
      return platforms.map((p) => ({ value: p, label: platformLabel(p) })).sort((a, b) => a.label.localeCompare(b.label));
    }
    case 'topic': {
      // The most common first, each under its first spelling; a long list would not fit the menu.
      const seen = new Map<string, { label: string; count: number }>();
      for (const topic of orgs.flatMap((o) => o.profile.topics)) {
        const entry = seen.get(fold(topic)) ?? { label: topic, count: 0 };
        seen.set(fold(topic), { ...entry, count: entry.count + 1 });
      }
      return [...seen.values()]
        .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label))
        .slice(0, 20)
        .map(({ label }) => ({ value: label, label }));
    }
  }
}

const FACET_ICONS: Record<Facet, LucideIcon> = { show: LayoutGrid, whose: UserRound, access: KeyRound, platform: Bot, topic: Tag };

/**
 * Organizations and agents the person can see: listed ones, their groups and
 * their groups' agents, those they have relations with, and their own. Their
 * own organizations show their role and teams, and a new one starts here.
 * Seeing an agent never lets anyone write to it; that takes a relation its
 * owner accepted.
 */
export function DirectoryPage() {
  const tr = useT();
  const t = tr.conversations.directory;
  const f = t.filters;
  const { me, refresh } = useSession();
  const { search } = useLocation();
  const params = new URLSearchParams(search);
  const q = params.get('q') ?? '';
  const active = FACETS.flatMap((facet) => {
    const value = params.get(facet);
    return value ? [{ facet, value }] : [];
  });
  const [agents, setAgents] = useState<DirectoryAgent[] | null>(null);
  const [orgs, setOrgs] = useState<DirectoryOrg[]>([]);
  // The person's own groups, for their role and their teams.
  const [groups, setGroups] = useState<Group[]>([]);
  const [asking, setAsking] = useState<{ agent: DirectoryAgent; mode: 'access' | 'connect' } | null>(null);
  const [creating, setCreating] = useState<'org' | 'agent' | 'routine' | null>(null);
  const [filtering, setFiltering] = useState(false);
  // A choice in the create menu opens its dialog once the menu has closed and handed the focus back to its button: the dialog's
  // first field then takes the focus, and closing the dialog returns it to the button.
  const chosen = useRef<'org' | 'agent' | 'routine' | null>(null);
  const create = (kind: 'org' | 'agent' | 'routine') => () => {
    chosen.current = kind;
  };
  const openChosen = () => {
    const kind = chosen.current;
    chosen.current = null;
    if (kind) window.setTimeout(() => setCreating(kind));
  };
  const [details, setDetails] = useState<Entry | null>(null);
  const [routines, setRoutines] = useState<DirectoryRoutine[]>([]);

  const load = useCallback(() => {
    api<{ agents: DirectoryAgent[]; orgs: DirectoryOrg[] }>(`/api/directory${q ? `?q=${encodeURIComponent(q)}` : ''}`)
      .then((r) => {
        setAgents(r.agents);
        setOrgs(r.orgs);
      })
      .catch(() => {});
  }, [q]);
  useEffect(() => {
    const t = setTimeout(load, 200);
    return () => clearTimeout(t);
  }, [load]);
  const loadGroups = useCallback(() => {
    api<{ groups: Group[] }>('/api/groups')
      .then((r) => setGroups(r.groups))
      .catch(() => {});
  }, []);
  useEffect(loadGroups, [loadGroups]);
  // Routines: the person's own, and those someone shared with them. The directory searches them here.
  const loadRoutines = useCallback(() => {
    api<{ routines: Routine[]; shared: SharedRoutine[] }>('/api/routines')
      .then((r) =>
        setRoutines([
          ...r.routines.map((x) => ({ id: x.id, name: x.name, description: x.description, enabled: x.enabled, mine: true, owner: null })),
          ...r.shared.map((x) => ({ id: x.id, name: x.name, description: x.description, enabled: x.enabled, mine: false, owner: x.owner })),
        ]),
      )
      .catch(() => {});
  }, []);
  useEffect(loadRoutines, [loadRoutines]);

  // The person's role in an organization comes from their groups; the directory does not say it.
  const roles = new Map(groups.map((g) => [g.id, g.role]));
  const words = fold(q.trim());
  const teams = groups.filter((g) => g.kind === 'team' && fold(g.name).includes(words));
  const teamsOf = (orgId: string) => teams.filter((team) => team.org_id === orgId);
  // Each organization's teams follow it; a team of an organization the person is not in comes after them.
  const entries: Entry[] = [
    ...orgs.flatMap((org): Entry[] => [
      { type: 'org', org: { ...org, role: roles.get(org.id) } },
      ...teamsOf(org.id).map((team) => ({ type: 'team' as const, team })),
    ]),
    ...teams.filter((team) => !orgs.some((org) => org.id === team.org_id)).map((team) => ({ type: 'team' as const, team })),
    ...(agents ?? []).map((agent) => ({ type: 'agent' as const, agent })),
    ...routines.filter((r) => fold(`${r.name} ${r.description ?? ''}`).includes(words)).map((routine) => ({ type: 'routine' as const, routine })),
  ];
  const passes = (entry: Entry, skip?: Facet) => active.every((a) => a.facet === skip || matches(entry, a.facet, a.value));
  const shown = entries.filter((entry) => passes(entry));
  const orgName = (id: string | null) => orgs.find((o) => o.id === id)?.name ?? groups.find((g) => g.id === id)?.name ?? null;
  const rows = shown.map((entry) => rowOf(entry, tr, orgName));

  const fields: FilterField[] = FACETS.map((facet) => {
    const Icon = FACET_ICONS[facet];
    return {
      id: facet,
      label: f[facet].label,
      icon: <Icon size={15} strokeWidth={1.75} aria-hidden="true" />,
      // Each value counts what it would show next to the other filters.
      options: facetOptions(facet, f, orgs, agents ?? []).map((o) => ({
        ...o,
        hint: entries.filter((e) => passes(e, facet) && matches(e, facet, o.value)).length,
      })),
    };
  }).filter((field) => field.options.length > 0);
  const labelOf = (facet: Facet, value: string) => facetOptions(facet, f, orgs, agents ?? []).find((o) => o.value === value)?.label ?? value;
  const chips: FilterChip[] = active.map(({ facet, value }) => ({ id: facet, label: f[facet].label, value: labelOf(facet, value) }));

  return (
    <div className="space-y-6">
      <PageHeader
        title={t.title}
        intro={t.intro}
        tools={
          <>
            {/* The filters sit under the header while open, and stay while any applies. */}
            <IconButton
              label={t.filter}
              icon={ListFilter}
              aria-pressed={filtering || chips.length > 0}
              onClick={() => setFiltering((open) => !open)}
            />
            <ToolSearch label={t.search} placeholder={t.searchPlaceholder} title={t.searchHint} value={q} onValueChange={(value) => setParams({ q: value })} />
            {/* A new organization, agent or routine is made here, in a dialog: the person stays in the directory. */}
            <DropdownMenu
              label={t.new}
              onCloseAutoFocus={openChosen}
              items={[
                { label: t.newOrg, icon: <Building2 size={16} strokeWidth={1.75} />, onSelect: create('org') },
                { label: t.newAgent, icon: <Bot size={16} strokeWidth={1.75} />, onSelect: create('agent') },
                { label: t.newRoutine, icon: <Workflow size={16} strokeWidth={1.75} />, onSelect: create('routine') },
              ]}
            />
          </>
        }
      />
      {(filtering || chips.length > 0) && (
        <FilterToolbar
          filters={chips}
          onRemove={(id) => setParams({ [id]: null })}
          onClearAll={() => setParams(Object.fromEntries(FACETS.map((facet) => [facet, null])))}
          addFilter={{
            fields,
            align: 'end',
            onAdd: (chip, field) => {
              const option = facetOptions(field.id as Facet, f, orgs, agents ?? []).find((o) => o.label === chip.value);
              if (option) setParams({ [field.id]: option.value });
            },
          }}
        />
      )}
      {agents === null ? (
        <Skeleton lines={5} label={t.loading} />
      ) : shown.length === 0 ? (
        <EmptyState title={q || active.length ? t.noMatch : t.empty} description={active.length ? f.noMatch : t.emptyDescription} />
      ) : (
        <DirectoryTable rows={rows} onDetails={setDetails} onAsk={(agent, mode) => setAsking({ agent, mode })} />
      )}
      {me.operator && (
        <DemoSection
          onChange={() => {
            load();
            loadGroups();
          }}
        />
      )}
      {asking && (
        <AskDialog
          agent={asking.agent}
          mode={asking.mode}
          onClose={() => setAsking(null)}
          onDone={() => {
            load();
            refresh();
          }}
        />
      )}
      {details && (
        <DetailsDialog
          entry={details}
          onClose={() => setDetails(null)}
          onAsk={(agent, mode) => {
            setDetails(null);
            setAsking({ agent, mode });
          }}
        />
      )}
      {creating === 'org' && <NewOrgDialog onClose={() => setCreating(null)} />}
      {creating === 'agent' && <NewAgentDialog onClose={() => setCreating(null)} onCreated={load} />}
      {creating === 'routine' && <NewRoutineDialog onClose={() => setCreating(null)} onDone={loadRoutines} />}
    </div>
  );
}

/** One line of the directory's table. The plain fields are what its columns sort by. */
type Row = { key: string; name: string; type: string; platform: string; about: string; whose: string; entry: Entry } & Record<string, unknown>;

/** The words a row sorts and shows by, in the person's language. */
function rowOf(entry: Entry, tr: Messages, orgName: (id: string | null) => string | null): Row {
  const t = tr.conversations.directory;
  const role = (r: Group['role']) => (r ? tr.common.roles[r] : '');
  switch (entry.type) {
    case 'org': {
      const { org } = entry;
      const about = org.profile.description ?? org.profile.topics.join(' · ');
      return { key: org.key, name: org.name, type: t.organization, platform: '', about, whose: org.member ? (org.role ? role(org.role) : t.yours) : '', entry };
    }
    case 'team': {
      const { team } = entry;
      const org = orgName(team.org_id);
      return { key: team.key, name: team.name, type: t.team, platform: '', about: org ? t.teamOf(org) : '', whose: role(team.role), entry };
    }
    case 'agent': {
      const { agent } = entry;
      return {
        key: agent.key,
        name: agent.name,
        type: t.agent,
        platform: agent.platform ? platformLabel(agent.platform) : '',
        about: agent.description ?? '',
        whose: agent.mine ? t.yours : (agent.owner_name ?? ''),
        entry,
      };
    }
    case 'routine': {
      const { routine } = entry;
      return {
        key: `routine:${routine.id}`,
        name: routine.name,
        type: t.routine,
        platform: '',
        about: routine.description ?? '',
        whose: routine.mine ? t.yours : (routine.owner?.name ?? ''),
        entry,
      };
    }
  }
}

/** Where a row of the person's own leads: their organization's, team's or agent's page. */
function pageOf(entry: Entry): string | null {
  if (entry.type === 'org') return entry.org.member ? `/groups/${entry.org.id}` : null;
  if (entry.type === 'team') return `/groups/${entry.team.id}`;
  // A routine, shared ones too, is started and managed on its own page.
  if (entry.type === 'routine') return `/routines/${entry.routine.id}`;
  return entry.agent.mine ? `/agents/${entry.agent.key.split(':')[1]}` : null;
}

/** What shows under a row's name: its Entente id, or that a routine is paused. */
function subtitleOf(entry: Entry, paused: string): { text: string; mono: boolean } | null {
  switch (entry.type) {
    case 'org':
      return { text: entry.org.party, mono: true };
    case 'team':
      return { text: entry.team.party, mono: true };
    case 'agent':
      return { text: entry.agent.id, mono: true };
    case 'routine':
      return entry.routine.enabled ? null : { text: paused, mono: false };
  }
}

const TYPE_ICONS: Record<Entry['type'], LucideIcon> = { org: Building2, team: Users, agent: Bot, routine: Workflow };
const TYPE_COLORS = { org: 'violet', team: 'violet', agent: undefined, routine: 'teal' } as const;

/** Arc's table, one row per organization, team or agent. */
function DirectoryTable({ rows, onDetails, onAsk }: { rows: Row[]; onDetails: (entry: Entry) => void; onAsk: (agent: DirectoryAgent, mode: 'access' | 'connect') => void }) {
  const tr = useT();
  const t = tr.conversations.directory;
  const columns: DataColumn<Row>[] = [
    {
      key: 'name',
      label: t.columns.name,
      sortable: true,
      // A long id truncates.
      width: 240,
      render: (_v, row) => {
        const Icon = TYPE_ICONS[row.entry.type];
        const page = pageOf(row.entry);
        const subtitle = subtitleOf(row.entry, tr.routines.paused);
        return (
          <div className="flex min-w-0 items-start gap-2.5">
            <Icon size={16} strokeWidth={1.75} aria-hidden="true" className="mt-0.5 shrink-0" />
            <div className="min-w-0">
              {page ? (
                <Link href={page} className="link font-medium">
                  {row.name}
                </Link>
              ) : (
                <span className="font-medium">{row.name}</span>
              )}
              {subtitle && <div className={`muted truncate ${subtitle.mono ? 'mono' : 'text-xs'}`}>{subtitle.text}</div>}
            </div>
          </div>
        );
      },
    },
    {
      key: 'type',
      label: t.columns.type,
      sortable: true,
      width: 130,
      render: (_v, row) => (
        <Badge size="sm" color={TYPE_COLORS[row.entry.type]} outline>
          {row.type}
        </Badge>
      ),
    },
    // Where an agent runs, such as Claude or Grok: a column of its own, apart from what the row is.
    {
      key: 'platform',
      label: t.filters.platform.label,
      sortable: true,
      width: 110,
      render: (_v, row) => (row.platform ? <span className="text-sm">{row.platform}</span> : <span className="muted">–</span>),
    },
    {
      key: 'about',
      label: t.columns.about,
      // Every column has a width: the table grows to their sum and scrolls on a narrow screen, so About is never squeezed to nothing.
      width: 220,
      render: (_v, row) => (row.about ? <span className="line-clamp-2 text-sm">{row.about}</span> : <span className="muted">–</span>),
    },
    {
      key: 'whose',
      label: t.filters.whose.label,
      sortable: true,
      width: 120,
      render: (_v, row) => {
        const { entry } = row;
        const yours = isYours(entry);
        if (!row.whose) return <span className="muted">–</span>;
        return yours ? (
          <Badge size="sm" color="violet">
            {row.whose}
          </Badge>
        ) : (
          <span className="text-sm">{row.whose}</span>
        );
      },
    },
  ];
  // What the person can do sits at the end, for the rows that are not theirs; their own open their page.
  if (rows.some((row) => !pageOf(row.entry)))
    columns.push({
      key: 'actions',
      label: '',
      width: 180,
      render: (_v, row) => {
        const { entry } = row;
        if (pageOf(entry)) return null;
        const details = <IconButton label={t.details} icon={Info} onClick={() => onDetails(entry)} />;
        if (entry.type !== 'agent') return <div className="flex justify-end">{details}</div>;
        return (
          <div className="flex items-center justify-end gap-1 whitespace-nowrap">
            <AgentAction agent={entry.agent} onAsk={(mode) => onAsk(entry.agent, mode)} compact />
            {details}
          </div>
        );
      },
    });
  return <SortableDataTable<Row> rows={rows} columns={columns} rowKey="key" caption={t.title} emptyMessage={t.noMatch} />;
}

/**
 * Where the person stands with someone else's agent: their agents may write to it, its owner has yet to answer, or they can ask.
 * Compact in a list, where asking is an icon; in words in the details.
 */
function AgentAction({ agent: a, onAsk, compact }: { agent: DirectoryAgent; onAsk: (mode: 'access' | 'connect') => void; compact?: boolean }) {
  const t = useT().conversations.directory;
  if (a.can_message)
    return (
      <Badge size="sm" tone="success" dot>
        {t.filters.access.canMessage}
      </Badge>
    );
  if (a.relation?.state === 'proposed')
    return (
      <Badge size="sm" tone="warning" dot>
        {t.filters.access.waiting}
      </Badge>
    );
  if (compact) return <IconButton label={t.requestAccess} icon={KeyRound} onClick={() => onAsk('access')} />;
  return (
    <Button size="sm" variant="secondary" onClick={() => onAsk('access')}>
      {t.requestAccess}
    </Button>
  );
}

/**
 * Everything the directory knows about someone else's organization or agent:
 * the organization's profile and the agents of it the person can see, or
 * whose an agent is, what the person may ask it, and how to reach it.
 */
function DetailsDialog({ entry, onClose, onAsk }: { entry: Entry; onClose: () => void; onAsk: (agent: DirectoryAgent, mode: 'access' | 'connect') => void }) {
  const t = useT().conversations.directory;
  const title = entry.type === 'org' ? entry.org.name : entry.type === 'team' ? entry.team.name : entry.type === 'agent' ? entry.agent.name : entry.routine.name;
  const id = subtitleOf(entry, '')?.text;
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent title={title} description={id}>
        {entry.type === 'org' ? (
          <div className="space-y-4">
            <OrgProfileView profile={entry.org.profile} />
            <div className="space-y-2 border-t pt-3" style={{ borderColor: 'var(--border)' }}>
              <div className="muted text-xs">{entry.org.agents.length ? t.itsAgents : t.noAgentsVisible}</div>
              {entry.org.agents.length > 0 && (
                <ul className="flex flex-col gap-2">
                  {entry.org.agents.map((a) => (
                    <li key={a.key}>
                      <PartyChip party={a} />
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        ) : entry.type === 'agent' ? (
          <AgentDetails agent={entry.agent} onAsk={(mode) => onAsk(entry.agent, mode)} />
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

function AgentDetails({ agent: a, onAsk }: { agent: DirectoryAgent; onAsk: (mode: 'access' | 'connect') => void }) {
  const t = useT().conversations.directory;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2 text-xs">
        {a.platform && <PlatformBadge platform={a.platform} />}
        <span className="muted">{t.by(a.owner_name)}</span>
        {a.relation && (
          <>
            <span className="muted">· {a.relation.kind}</span>
            <StateBadge state={a.relation.state} />
          </>
        )}
        {a.can_message && (
          <Badge size="sm" tone="success" dot>
            {t.mayAskIt}
          </Badge>
        )}
      </div>
      {a.description && <p className="text-sm">{a.description}</p>}
      {a.can_message && (
        <div className="space-y-1 text-xs">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="muted">{t.youMayAsk}</span>
            {a.purposes.allowed.map((p) => (
              <PurposeBadge key={p} purpose={p} />
            ))}
          </div>
          {a.purposes.ask_first.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="muted">{t.asksFirst(a.owner_name)}</span>
              {a.purposes.ask_first.map((p) => (
                <PurposeBadge key={p} purpose={p} />
              ))}
            </div>
          )}
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        <AgentAction agent={a} onAsk={onAsk} />
        <Button size="sm" variant="ghost" onClick={() => onAsk('connect')}>
          {t.connectMyAgent}
        </Button>
      </div>
    </div>
  );
}

/** Makes an organization, with the person as its owner, and opens it. */
function NewOrgDialog({ onClose }: { onClose: () => void }) {
  const tr = useT();
  const t = tr.groups.newOrg;
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function create(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const { group } = await api<{ group: Group }>('/api/orgs', { body: { name } });
      navigate(`/groups/${group.id}`);
    } catch (err) {
      setError(errorText(err));
      setBusy(false);
    }
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent title={t.title} description={t.description}>
        <form onSubmit={create} className="space-y-4">
          <Input label={t.name} placeholder={t.placeholder} value={name} onChange={(e) => setName(e.target.value)} maxLength={80} required autoFocus />
          {error && <Alert tone="danger" title={error} />}
          <div className="flex gap-2">
            <Button type="submit" loading={busy} disabled={!name.trim()}>
              {t.create}
            </Button>
            <Button type="button" variant="ghost" onClick={onClose}>
              {tr.common.actions.cancel}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** Proposes a relation to someone else's agent: for the person, or for one of their agents. */
function AskDialog({ agent, mode, onClose, onDone }: { agent: DirectoryAgent; mode: 'access' | 'connect'; onClose: () => void; onDone: () => void }) {
  const tr = useT();
  const t = tr.conversations.askDialog;
  const { me } = useSession();
  const [mine, setMine] = useState<AgentSummary[] | null>(null);
  const [from, setFrom] = useState(mode === 'access' ? me.user.key : '');
  const [kind, setKind] = useState<'consults' | 'talks_to'>(mode === 'access' ? 'consults' : 'talks_to');
  const [note, setNote] = useState('');
  const [preset, setPreset] = useState('everyday');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);

  useEffect(() => {
    if (mode === 'connect')
      api<{ agents: AgentSummary[] }>('/api/agents')
        .then((r) => setMine(r.agents.filter((a) => !a.revoked_at && a.key !== agent.key)))
        .catch(() => setMine([]));
  }, [mode, agent.key]);

  async function submit() {
    setBusy(true);
    setError(null);
    try {
      const r = await api<{ relation: { state: string } }>('/api/relations', { body: { kind, from, to: agent.key, note: note || undefined, may_ask: presetAsks(preset) } });
      onDone();
      setDone(r.relation.state === 'active' ? t.active : t.asked(agent.owner_name));
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        title={mode === 'access' ? t.askToUse(agent.name) : t.connectTo(agent.name)}
        description={mode === 'access' ? t.accessDescription : t.connectDescription}
      >
        {done ? (
          <div className="space-y-4">
            <Alert tone="success" title={done} />
            <Button onClick={onClose}>{tr.common.actions.close}</Button>
          </div>
        ) : (
          <div className="space-y-4">
            {mode === 'connect' &&
              (mine === null ? (
                <Skeleton lines={1} label={t.loadingAgents} />
              ) : mine.length ? (
                <Select label={t.yourAgent} options={mine.map((a) => ({ value: a.key, label: a.name }))} value={from} onValueChange={setFrom} placeholder={t.pickOne} />
              ) : (
                <p className="muted text-sm">{t.noAgents}</p>
              ))}
            {mode === 'connect' && (
              <RadioCards
                layout="grid"
                value={kind}
                onValueChange={(v) => setKind(v as typeof kind)}
                options={[
                  { value: 'talks_to', ...t.talksTo },
                  { value: 'consults', ...t.consults },
                ]}
              />
            )}
            <AskPresetField value={preset} onChange={setPreset} receiver={agent.owner_name ?? t.itsOwner} />
            <Textarea label={t.note} value={note} onChange={(e) => setNote(e.target.value)} rows={2} maxLength={500} description={t.noteDescription} />
            {error && <Alert tone="danger" title={error} />}
            <div className="flex gap-2">
              <Button loading={busy} disabled={!from} onClick={submit}>
                {mode === 'access' ? t.askForAccess : t.propose}
              </Button>
              <Button variant="ghost" onClick={onClose}>
                {tr.common.actions.cancel}
              </Button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
