import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Bot, Building2, KeyRound, LayoutGrid, Plus, Tag, UserRound, Users, type LucideIcon } from 'lucide-react';
import { Input } from '@/components/arc/input/input';
import { SearchField } from '@/components/arc/search-field/search-field';
import { FilterToolbar, type FilterChip, type FilterField } from '@/components/arc/filter-toolbar/filter-toolbar';
import { Select } from '@/components/arc/select/select';
import { Button } from '@/components/arc/button/button';
import { Alert } from '@/components/arc/alert/alert';
import { Badge } from '@/components/arc/badge/badge';
import { EmptyState } from '@/components/arc/empty-state/empty-state';
import { Skeleton } from '@/components/arc/skeleton/skeleton';
import { Dialog, DialogContent } from '@/components/arc/dialog/dialog';
import { RadioCards } from '@/components/arc/radio-cards/radio-cards';
import { Textarea } from '@/components/arc/textarea/textarea';
import type { Messages } from '@/i18n';
import { api, errorText, platformLabel, type AgentSummary, type DirectoryAgent, type DirectoryOrg, type Group } from '@/lib/api';
import { useT } from '@/lib/i18n';
import { useSession } from '@/lib/me';
import { Link, navigate, useLocation } from '@/lib/router';
import { PageTitle, PartyChip, PlatformBadge, StateBadge } from './shared';
import { AskPresetField, PurposeBadge, presetAsks } from './purpose-parts';
import { OrgProfileView } from './OrgProfile';
import { DemoSection } from './DemoSection';

/** What the directory filters by. Each facet keeps what it describes and drops the rest: a platform shows agents only. */
const FACETS = ['show', 'whose', 'access', 'platform', 'topic'] as const;
type Facet = (typeof FACETS)[number];
type Entry = { type: 'org'; org: DirectoryOrg } | { type: 'team'; team: Group } | { type: 'agent'; agent: DirectoryAgent };

/** Topics match whatever their case or accents, as find_orgs does. */
const fold = (text: string): string => text.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();

function matches(entry: Entry, facet: Facet, value: string): boolean {
  switch (facet) {
    case 'show':
      return value === 'agents' ? entry.type === 'agent' : entry.type !== 'agent';
    case 'whose': {
      const yours = entry.type === 'org' ? entry.org.member : entry.type === 'team' || entry.agent.mine;
      return value === 'yours' ? yours : !yours;
    }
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
  const t = useT().conversations.directory;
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
  const [creating, setCreating] = useState(false);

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

  const mine = new Map(groups.map((g) => [g.id, g]));
  const teamsOf = (orgId: string) => groups.filter((g) => g.kind === 'team' && g.org_id === orgId);
  // A team of an organization the person is not in still belongs on their list.
  const looseTeams = groups.filter((g) => g.kind === 'team' && !groups.some((o) => o.kind === 'org' && o.id === g.org_id));
  const words = fold(q.trim());
  const entries: Entry[] = [
    ...orgs.map((org) => ({ type: 'org' as const, org })),
    ...looseTeams.filter((team) => fold(team.name).includes(words)).map((team) => ({ type: 'team' as const, team })),
    ...(agents ?? []).map((agent) => ({ type: 'agent' as const, agent })),
  ];
  const passes = (entry: Entry, skip?: Facet) => active.every((a) => a.facet === skip || matches(entry, a.facet, a.value));
  const shown = entries.filter((entry) => passes(entry));
  const shownOrgs = shown.flatMap((e) => (e.type === 'org' ? [e.org] : []));
  const shownTeams = shown.flatMap((e) => (e.type === 'team' ? [e.team] : []));
  const shownAgents = shown.flatMap((e) => (e.type === 'agent' ? [e.agent] : []));
  const hasGroups = shownOrgs.length + shownTeams.length > 0;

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
      <div className="flex flex-wrap items-start justify-between gap-4">
        <PageTitle title={t.title}>{t.intro}</PageTitle>
        <Button onClick={() => setCreating(true)}>
          <Plus size={16} strokeWidth={1.75} aria-hidden="true" /> {t.newOrg}
        </Button>
      </div>
      <div className="space-y-3">
        <div className="max-w-md">
          <SearchField label={t.search} placeholder={t.searchPlaceholder} value={q} onValueChange={(value) => setParams({ q: value })} />
        </div>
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
      </div>
      {hasGroups && (
        <section className="space-y-3" aria-labelledby="directory-orgs">
          <h2 id="directory-orgs" className="text-xl font-semibold">
            {t.organizations}
          </h2>
          <ul className="grid gap-4 md:grid-cols-2">
            {shownOrgs.map((o) => (
              <OrgCard key={o.key} org={o} group={mine.get(o.id)} teams={teamsOf(o.id)} />
            ))}
            {shownTeams.map((team) => (
              <TeamCard key={team.key} team={team} />
            ))}
          </ul>
        </section>
      )}
      {hasGroups && shownAgents.length > 0 && <h2 className="text-xl font-semibold">{t.agents}</h2>}
      {agents === null ? (
        <Skeleton lines={5} label={t.loading} />
      ) : shown.length === 0 ? (
        <EmptyState title={q || active.length ? t.noMatch : t.empty} description={active.length ? f.noMatch : t.emptyDescription} />
      ) : (
        shownAgents.length > 0 && (
          <ul className="grid gap-4 md:grid-cols-2">
            {shownAgents.map((a) => (
              <AgentCard key={a.key} agent={a} onAsk={(mode) => setAsking({ agent: a, mode })} />
            ))}
          </ul>
        )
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
      {creating && <NewOrgDialog onClose={() => setCreating(false)} />}
    </div>
  );
}

/**
 * An organization's card: its profile, and the agents of it the person can
 * see. In the person's own organizations, their role and its teams.
 */
function OrgCard({ org, group, teams }: { org: DirectoryOrg; group: Group | undefined; teams: Group[] }) {
  const tr = useT();
  const t = tr.conversations.directory;
  return (
    <li className="panel flex flex-col gap-3 p-5">
      <div className="flex items-start gap-3">
        <Building2 size={18} strokeWidth={1.75} aria-hidden="true" className="mt-1 shrink-0" />
        <div className="min-w-0 flex-1">
          {org.member ? (
            <Link href={`/groups/${org.id}`} className="link font-semibold">
              {org.name}
            </Link>
          ) : (
            <span className="font-semibold">{org.name}</span>
          )}
          <div className="muted mono truncate">{org.party}</div>
        </div>
        {group?.role ? (
          <Badge size="sm" color="violet">
            {tr.common.roles[group.role]}
          </Badge>
        ) : (
          <Badge size="sm" color="violet" outline>
            {t.organization}
          </Badge>
        )}
      </div>
      <OrgProfileView profile={org.profile} />
      {teams.length > 0 && (
        <div className="space-y-2">
          <div className="muted text-xs">{t.itsTeams}</div>
          <ul className="space-y-1 text-sm">
            {teams.map((team) => (
              <li key={team.id} className="flex items-center gap-2">
                <Users size={14} strokeWidth={1.75} aria-hidden="true" />
                <Link href={`/groups/${team.id}`} className="link">
                  {team.name}
                </Link>
                <span className="muted text-xs">{team.role && tr.common.roles[team.role]}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
      <div className="mt-auto space-y-2 border-t pt-3" style={{ borderColor: 'var(--border)' }}>
        <div className="muted text-xs">{org.agents.length ? t.itsAgents : t.noAgentsVisible}</div>
        {org.agents.length > 0 && (
          <ul className="flex flex-col gap-2">
            {org.agents.map((a) => (
              <li key={a.key}>
                <PartyChip party={a} />
              </li>
            ))}
          </ul>
        )}
      </div>
    </li>
  );
}

/** A team the person is in, in an organization they are not a member of. */
function TeamCard({ team }: { team: Group }) {
  const tr = useT();
  return (
    <li className="panel flex items-start gap-3 p-5">
      <Users size={18} strokeWidth={1.75} aria-hidden="true" className="mt-1 shrink-0" />
      <div className="min-w-0 flex-1">
        <Link href={`/groups/${team.id}`} className="link font-semibold">
          {team.name}
        </Link>
        <div className="muted mono truncate">{team.party}</div>
      </div>
      <Badge size="sm" color="violet">
        {team.role ? tr.common.roles[team.role] : tr.conversations.directory.team}
      </Badge>
    </li>
  );
}

/** An agent's card: whose it is, what the person may ask it, and how to reach it. */
function AgentCard({ agent: a, onAsk }: { agent: DirectoryAgent; onAsk: (mode: 'access' | 'connect') => void }) {
  const t = useT().conversations.directory;
  return (
    <li className="panel flex flex-col gap-3 p-5">
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          {a.mine ? (
            <Link href={`/agents/${a.key.split(':')[1]}`} className="link font-semibold">
              {a.name}
            </Link>
          ) : (
            <span className="font-semibold">{a.name}</span>
          )}
          <div className="muted mono truncate">{a.id}</div>
        </div>
        {a.platform && <PlatformBadge platform={a.platform} />}
      </div>
      {a.description && <p className="text-sm">{a.description}</p>}
      <div className="flex flex-wrap items-center gap-2 text-xs">
        {a.mine ? (
          <Badge size="sm" color="violet">
            {t.yours}
          </Badge>
        ) : (
          <span className="muted">{t.by(a.owner_name)}</span>
        )}
        {a.relation && (
          <>
            <span className="muted">· {a.relation.kind}</span>
            <StateBadge state={a.relation.state} />
          </>
        )}
        {a.can_message && !a.mine && (
          <Badge size="sm" tone="success" dot>
            {t.mayAskIt}
          </Badge>
        )}
      </div>
      {a.can_message && !a.mine && (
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
      <div className="mt-auto flex flex-wrap gap-2">
        {a.can_message ? (
          <Button size="sm" onClick={() => navigate(`/conversations?to=${encodeURIComponent(a.key)}`)}>
            {t.message}
          </Button>
        ) : (
          a.relation?.state !== 'proposed' && (
            <Button size="sm" variant="secondary" onClick={() => onAsk('access')}>
              {t.requestAccess}
            </Button>
          )
        )}
        {!a.mine && (
          <Button size="sm" variant="ghost" onClick={() => onAsk('connect')}>
            {t.connectMyAgent}
          </Button>
        )}
      </div>
    </li>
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
