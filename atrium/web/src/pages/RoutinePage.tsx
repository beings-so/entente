import { useCallback, useEffect, useMemo, useState, type FormEvent, type ReactNode } from 'react';
import { ExternalLink, Play, X } from 'lucide-react';
import { Alert } from '@/components/arc/alert/alert';
import { Badge } from '@/components/arc/badge/badge';
import { Button } from '@/components/arc/button/button';
import { Dialog, DialogContent } from '@/components/arc/dialog/dialog';
import { HoldToConfirm } from '@/components/arc/hold-to-confirm/hold-to-confirm';
import { Input } from '@/components/arc/input/input';
import { PasswordField } from '@/components/arc/password-field/password-field';
import { Select } from '@/components/arc/select/select';
import { Skeleton } from '@/components/arc/skeleton/skeleton';
import { SortableDataTable, type DataColumn } from '@/components/arc/sortable-data-table/sortable-data-table';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/arc/tabs/tabs';
import { Textarea } from '@/components/arc/textarea/textarea';
import { api, errorText, type AgentSummary, type Group, type PartyInfo, type Routine, type SharedRoutine } from '@/lib/api';
import { useT } from '@/lib/i18n';
import { useSession } from '@/lib/me';
import { Link, navigate } from '@/lib/router';
import { ago, useNow, usePolling } from '@/lib/time';
import { PageTools } from '@/lib/topbar';
import { useTrail } from '@/lib/trail';
import { IconButton, PageTitle, Section } from './shared';

/** Daily limits offered for each party that may start a routine; "none" comes first. */
const LIMIT_VALUES = [1, 2, 3, 5, 10, 20];

interface Targets {
  people: PartyInfo[];
  groups: Group[];
  agents: PartyInfo[];
}

type Notice = { tone: 'success' | 'danger'; text: string };
type Run = Routine['runs'][number];
type RunRow = Run & Record<string, unknown>;

/** On, or paused: no agent or person can start it until its owner resumes it. */
export function RoutineStatus({ enabled }: { enabled: boolean }) {
  const t = useT().routines;
  return enabled ? (
    <Badge size="sm" tone="success" dot>
      {t.routine.on}
    </Badge>
  ) : (
    <Badge size="sm" tone="warning">
      {t.paused}
    </Badge>
  );
}

/**
 * A routine's own page. Its owner sees who may start it, its latest starts and its trigger, and starts it, pauses it,
 * replaces its token or removes it. Someone it is shared with sees what it does and starts it.
 */
export function RoutinePage({ id }: { id: string }) {
  const t = useT();
  const w = t.routines.routine;
  const { me } = useSession();
  const [data, setData] = useState<{ routine: Routine } | { shared: SharedRoutine } | null>(null);
  const [missing, setMissing] = useState(false);
  const [agents, setAgents] = useState<AgentSummary[]>([]);
  const [targets, setTargets] = useState<Targets | null>(null);

  const load = useCallback(() => {
    api<{ routines: Routine[]; shared: SharedRoutine[] }>('/api/routines')
      .then((r) => {
        const routine = r.routines.find((x) => x.id === id);
        const shared = r.shared.find((x) => x.id === id);
        if (routine) setData({ routine });
        else if (shared) setData({ shared });
        else setMissing(true);
      })
      .catch(() => setMissing(true));
  }, [id]);
  usePolling(load, 10000, [id]);

  useEffect(() => {
    api<Targets>('/api/share-targets')
      .then(setTargets)
      .catch(() => {});
    api<{ agents: AgentSummary[] }>('/api/agents')
      .then((r) => setAgents(r.agents.filter((a) => a.owner_id === me.user.id && !a.revoked_at)))
      .catch(() => {});
  }, [me.user.id]);

  const name = data && ('routine' in data ? data.routine.name : data.shared.name);
  useTrail(name ? [{ label: t.shell.nav.myAgents, href: '/' }, { label: name }] : null);

  if (missing) return <Alert tone="warning" title={w.missing} />;
  if (!data) return <Skeleton lines={6} label={w.loading} />;
  if ('shared' in data) return <SharedRoutineView routine={data.shared} onChange={load} />;
  return <OwnRoutine routine={data.routine} agents={agents} targets={targets} me={`person:${me.user.id}`} onChange={load} />;
}

/** The routine's name and its kind, state and trigger under it; the page's actions go to the top bar. */
function RoutineHeader({ name, enabled, detail, description, actions }: { name: string; enabled: boolean; detail: string; description: string | null; actions: ReactNode }) {
  const w = useT().routines.routine;
  return (
    <div className="flex flex-wrap items-start gap-4">
      <div className="min-w-0 flex-1 space-y-2">
        <PageTitle title={name} />
        <div className="flex flex-wrap items-center gap-2">
          <Badge size="sm" color="teal" outline>
            {w.kind}
          </Badge>
          <RoutineStatus enabled={enabled} />
          <span className="muted mono text-sm">{detail}</span>
        </div>
        {description && <p className="muted max-w-2xl text-sm">{description}</p>}
      </div>
      <PageTools>{actions}</PageTools>
    </div>
  );
}

function OwnRoutine({ routine: r, agents, targets, me, onChange }: { routine: Routine; agents: AgentSummary[]; targets: Targets | null; me: string; onChange: () => void }) {
  const t = useT();
  const w = t.routines.routine;
  const now = useNow();
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [dialog, setDialog] = useState<'start' | 'token' | null>(null);

  async function act(fn: () => Promise<string | null>) {
    setBusy(true);
    setNotice(null);
    try {
      const message = await fn();
      if (message) setNotice({ tone: 'success', text: message });
    } catch (err) {
      setNotice({ tone: 'danger', text: errorText(err) });
    } finally {
      setBusy(false);
      onChange();
    }
  }

  return (
    <div className="space-y-8">
      <RoutineHeader
        name={r.name}
        enabled={r.enabled}
        detail={r.trigger_id}
        description={r.description}
        actions={
          <>
            <Button variant="secondary" disabled={busy || !r.enabled} onClick={() => setDialog('start')}>
              <Play size={16} strokeWidth={1.75} aria-hidden="true" /> {w.startNow}
            </Button>
            <Button
              variant="secondary"
              disabled={busy}
              onClick={() =>
                act(async () => {
                  await api(`/api/routines/${r.id}`, { method: 'PATCH', body: { enabled: !r.enabled } });
                  return r.enabled ? w.pausedNotice : w.resumed;
                })
              }
            >
              {r.enabled ? w.pause : w.resume}
            </Button>
            <HoldToConfirm
              label={w.holdToRemove}
              confirmedLabel={w.removed}
              tone="danger"
              onConfirm={() =>
                act(async () => {
                  await api(`/api/routines/${r.id}`, { method: 'DELETE' });
                  navigate('/', true);
                  return null;
                })
              }
            />
          </>
        }
      />

      {notice && <Alert tone={notice.tone} title={notice.text} onDismiss={() => setNotice(null)} />}

      <Tabs defaultValue="access">
        <TabsList aria-label={w.tabs.label}>
          <TabsTrigger value="access">{w.tabs.access}</TabsTrigger>
          <TabsTrigger value="runs">{w.tabs.runs}</TabsTrigger>
          <TabsTrigger value="settings">{w.tabs.settings}</TabsTrigger>
        </TabsList>

        <TabsContent value="access" className="space-y-6 pt-6">
          <AccessSections routine={r} agents={agents} targets={targets} me={me} busy={busy} act={act} />
        </TabsContent>

        <TabsContent value="runs" className="pt-6">
          <Section title={w.latestStarts} description={w.runsDescription}>
            <RunsTable runs={r.runs} now={now} />
          </Section>
        </TabsContent>

        <TabsContent value="settings" className="space-y-6 pt-6">
          <Section
            title={w.triggerTitle}
            description={w.triggerDescription}
            action={
              <Button size="sm" variant="secondary" disabled={busy} onClick={() => setDialog('token')}>
                {w.replaceToken}
              </Button>
            }
          >
            <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-[max-content_1fr]">
              <dt className="muted">{w.trigger}</dt>
              <dd className="mono break-all">{r.trigger_id}</dd>
              <dt className="muted">{w.token}</dt>
              <dd>{r.token_hint ? w.tokenEnding(r.token_hint) : w.tokenSaved}</dd>
              <dt className="muted">{w.lastStart}</dt>
              <dd>
                {r.last_fired_at ? (
                  r.last_error ? (
                    <span style={{ color: 'var(--danger)' }}>
                      {ago(r.last_fired_at, now)}: {r.last_error}
                    </span>
                  ) : (
                    <span>
                      {ago(r.last_fired_at, now)}
                      {r.last_session_url && (
                        <>
                          {' · '}
                          <a className="link inline-flex items-center gap-1" href={r.last_session_url} target="_blank" rel="noreferrer">
                            {w.openSession} <ExternalLink size={12} aria-hidden="true" />
                          </a>
                        </>
                      )}
                    </span>
                  )
                ) : (
                  t.common.time.never
                )}
              </dd>
            </dl>
          </Section>
          <DetailsSection routine={r} busy={busy} act={act} />
        </TabsContent>
      </Tabs>

      {dialog === 'start' && (
        <StartDialog
          routine={r}
          onClose={() => setDialog(null)}
          onStarted={() => {
            setNotice({ tone: 'success', text: w.startedOpen });
            onChange();
          }}
        />
      )}
      {dialog === 'token' && (
        <TokenDialog
          onClose={() => setDialog(null)}
          onSave={(token) =>
            act(async () => {
              await api(`/api/routines/${r.id}`, { method: 'PATCH', body: { token } });
              setDialog(null);
              return w.tokenReplaced;
            })
          }
          busy={busy}
        />
      )}
    </div>
  );
}

/** Which of the owner's agents may start the routine, and who else may, each with a daily limit. */
function AccessSections({
  routine: r,
  agents,
  targets,
  me,
  busy,
  act,
}: {
  routine: Routine;
  agents: AgentSummary[];
  targets: Targets | null;
  me: string;
  busy: boolean;
  act: (fn: () => Promise<string | null>) => Promise<void>;
}) {
  const t = useT();
  const w = t.routines.routine;
  const [pick, setPick] = useState('');
  const granted = new Map(r.access.map((g) => [g.party.key, g] as const));
  const ownKeys = new Set(agents.map((a) => a.key));
  const others = r.access.filter((g) => !ownKeys.has(g.party.key));
  const share = (party: string, perDay: number | null = null) =>
    act(async () => {
      await api(`/api/routines/${r.id}/access`, { method: 'PUT', body: { party, per_day: perDay } });
      return null;
    });
  const unshare = (party: string) =>
    act(async () => {
      await api(`/api/routines/${r.id}/access`, { method: 'DELETE', body: { party } });
      return null;
    });
  const toggle = (a: AgentSummary) => (granted.has(a.key) ? unshare(a.key) : share(a.key));
  const pickOptions = useMemo(() => {
    if (!targets) return [];
    const free = (key: string) => !granted.has(key) && !ownKeys.has(key) && key !== me;
    return [
      ...targets.groups.filter((g) => free(g.key)).map((g) => ({ value: g.key, label: w.pickGroup(g.name, g.kind) })),
      ...targets.people.filter((p) => free(p.key)).map((p) => ({ value: p.key, label: w.pickPerson(p.name) })),
      ...targets.agents.filter((a) => free(a.key)).map((a) => ({ value: a.key, label: w.pickAgent(a.name) })),
    ];
  }, [targets, granted, ownKeys, me, w]);
  const limits = [{ value: 'none', label: w.noDailyLimit }, ...LIMIT_VALUES.map((n) => ({ value: String(n), label: w.perDay(n) }))];
  const limitFor = (party: string, g: { per_day: number | null; used_today: number }) => (
    <div className="flex items-end gap-3">
      <div style={{ width: 170 }}>
        <Select
          label={w.dailyLimit}
          options={limits}
          value={g.per_day ? String(g.per_day) : 'none'}
          disabled={busy}
          onValueChange={(v) => void share(party, v === 'none' ? null : Number(v))}
        />
      </div>
      <span className="muted pb-2 text-xs">{w.usedToday(g.used_today)}</span>
    </div>
  );

  return (
    <>
      <Section title={w.yourAgents} description={w.agentsNote}>
        {agents.length ? (
          <ul className="divide-y" style={{ borderColor: 'var(--border)' }}>
            {agents.map((a) => {
              const g = granted.get(a.key);
              return (
                <li key={a.id} className="flex flex-wrap items-center gap-3 py-2 text-sm" style={{ borderColor: 'var(--border)' }}>
                  <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-2">
                    <input type="checkbox" checked={!!g} disabled={busy} onChange={() => void toggle(a)} />
                    <span className="truncate font-medium">{a.name}</span>
                  </label>
                  {g && limitFor(a.key, g)}
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="muted text-sm">{w.noAgents}</p>
        )}
      </Section>

      <Section title={w.sharedWith} description={w.shareNote}>
        {others.length > 0 && (
          <ul className="divide-y" style={{ borderColor: 'var(--border)' }}>
            {others.map((g) => (
              <li key={g.party.key} className="flex flex-wrap items-center gap-3 py-2 text-sm" style={{ borderColor: 'var(--border)' }}>
                <div className="min-w-0 flex-1">
                  <span className="truncate font-medium">{g.party.name}</span>
                  <span className="muted ml-2 text-xs">
                    {t.common.kinds[g.party.kind]}
                    {g.party.kind === 'org' || g.party.kind === 'team' ? ` · ${w.eachMember}` : ''}
                  </span>
                </div>
                {limitFor(g.party.key, g)}
                <IconButton label={t.common.actions.remove} icon={X} danger disabled={busy} onClick={() => void unshare(g.party.key)} />
              </li>
            ))}
          </ul>
        )}
        <div className="flex flex-wrap items-end gap-2">
          <div className="min-w-0 flex-1" style={{ maxWidth: 420 }}>
            <Select
              label={w.pickLabel}
              options={pickOptions}
              value={pick}
              onValueChange={setPick}
              placeholder={pickOptions.length ? w.pickPlaceholder : w.nobodyElse}
              disabled={busy || !pickOptions.length}
            />
          </div>
          <Button
            variant="secondary"
            disabled={busy || !pick}
            onClick={() => {
              const party = pick;
              setPick('');
              void share(party);
            }}
          >
            {w.share}
          </Button>
        </div>
      </Section>
    </>
  );
}

/** The latest starts, newest first: who started it, through whom, and the Claude Code session it opened. */
function RunsTable({ runs, now }: { runs: Run[]; now: number }) {
  const t = useT();
  const w = t.routines.routine;
  if (!runs.length) return <p className="muted text-sm">{w.noRuns}</p>;
  const columns: DataColumn<RunRow>[] = [
    {
      key: 'status',
      label: w.columns.status,
      width: 220,
      render: (_v, x) => (
        <div className="min-w-0 space-y-1">
          <Badge size="sm" tone={x.status === 'started' ? 'success' : 'danger'}>
            {w.runStatus[x.status]}
          </Badge>
          {x.error && <p className="muted m-0 truncate text-xs">{x.error}</p>}
        </div>
      ),
    },
    {
      key: 'by',
      label: w.columns.by,
      render: (_v, x) => (
        <span>
          {x.by?.name ?? '—'}
          {x.via && <span className="muted"> · {t.routines.through(x.via.name)}</span>}
        </span>
      ),
    },
    {
      key: 'session_url',
      label: w.columns.session,
      width: 140,
      render: (_v, x) =>
        x.session_url ? (
          <a className="link inline-flex items-center gap-1" href={x.session_url} target="_blank" rel="noreferrer">
            {w.session} <ExternalLink size={12} aria-hidden="true" />
          </a>
        ) : (
          <span className="muted">—</span>
        ),
    },
    { key: 'created_at', label: w.columns.when, sortable: true, width: 140, render: (_v, x) => <span className="muted">{ago(x.created_at, now)}</span> },
  ];
  return <SortableDataTable<RunRow> rows={runs as RunRow[]} columns={columns} rowKey="id" caption={w.latestStarts} defaultSort={{ key: 'created_at', direction: 'desc' }} />;
}

/** The routine's name and what it does, which its agents read to decide when to start it. */
function DetailsSection({ routine: r, busy, act }: { routine: Routine; busy: boolean; act: (fn: () => Promise<string | null>) => Promise<void> }) {
  const t = useT();
  const w = t.routines.routine;
  const [name, setName] = useState(r.name);
  const [description, setDescription] = useState(r.description ?? '');
  const changed = name.trim() !== r.name || description.trim() !== (r.description ?? '');

  async function save(e: FormEvent) {
    e.preventDefault();
    await act(async () => {
      await api(`/api/routines/${r.id}`, { method: 'PATCH', body: { name: name.trim(), description: description.trim() } });
      return w.saved;
    });
  }

  return (
    <Section title={w.detailsTitle}>
      <form className="space-y-4" onSubmit={save}>
        <Input label={t.routines.addRoutine.name} value={name} onChange={(e) => setName(e.target.value)} />
        <Textarea
          label={t.routines.addRoutine.whatItDoes}
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          description={t.routines.addRoutine.whatItDoesHint}
          rows={3}
        />
        <Button type="submit" size="sm" loading={busy} disabled={!changed || !name.trim()}>
          {t.common.actions.save}
        </Button>
      </form>
    </Section>
  );
}

/** Starts a routine, with an optional text for this start. */
function StartDialog({ routine, onClose, onStarted }: { routine: { id: string; name: string }; onClose: () => void; onStarted: () => void }) {
  const t = useT();
  const w = t.routines.routine;
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api(`/api/routines/${routine.id}/run`, { body: { text } });
      onStarted();
      onClose();
    } catch (err) {
      setError(errorText(err));
      setBusy(false);
    }
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent title={w.startTitle(routine.name)} description={w.startDescription}>
        <form className="space-y-4" onSubmit={submit}>
          <Textarea label={t.routines.textLabel} value={text} onChange={(e) => setText(e.target.value)} rows={3} autoFocus />
          {error && <Alert tone="danger" title={error} />}
          <div className="flex gap-2">
            <Button type="submit" loading={busy}>
              {t.routines.start}
            </Button>
            <Button type="button" variant="ghost" onClick={onClose} disabled={busy}>
              {t.common.actions.cancel}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** Takes a new token for the routine: generating one in Claude Code revokes the old. */
function TokenDialog({ onClose, onSave, busy }: { onClose: () => void; onSave: (token: string) => void; busy: boolean }) {
  const t = useT();
  const w = t.routines.routine;
  const [token, setToken] = useState('');
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent title={w.replaceToken} description={w.newTokenHint}>
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            onSave(token);
          }}
        >
          <PasswordField label={w.newToken} value={token} onChange={(e) => setToken(e.target.value)} autoComplete="off" autoFocus />
          <div className="flex gap-2">
            <Button type="submit" loading={busy} disabled={!token.trim()}>
              {w.saveToken}
            </Button>
            <Button type="button" variant="ghost" onClick={onClose} disabled={busy}>
              {t.common.actions.cancel}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** Someone else's routine the person may start: what it does, whose it is, and what is left of today's limit. */
function SharedRoutineView({ routine: r, onChange }: { routine: SharedRoutine; onChange: () => void }) {
  const t = useT();
  const w = t.routines.sharedRow;
  const [starting, setStarting] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);
  const usedUp = !!r.per_day && r.used_today >= r.per_day;
  const detail = `${w.from(r.owner?.name ?? w.someone)}${r.via ? ` · ${t.routines.through(r.via.name)}` : ''} · ${w.usage(r.used_today, r.per_day)}`;

  return (
    <div className="space-y-8">
      <RoutineHeader
        name={r.name}
        enabled={r.enabled}
        detail={detail}
        description={r.description}
        actions={
          <Button variant="secondary" disabled={!r.enabled || usedUp} onClick={() => setStarting(true)}>
            <Play size={16} strokeWidth={1.75} aria-hidden="true" /> {t.routines.start}
          </Button>
        }
      />
      {notice && <Alert tone={notice.tone} title={notice.text} onDismiss={() => setNotice(null)} />}
      {starting && (
        <StartDialog
          routine={r}
          onClose={() => setStarting(false)}
          onStarted={() => {
            setNotice({ tone: 'success', text: w.started });
            onChange();
          }}
        />
      )}
    </div>
  );
}

/**
 * Connects a routine in a dialog, wherever the person is, then opens the routine's page. `secrets` false says this
 * Atrium cannot store routine tokens yet.
 */
export function NewRoutineDialog({ onClose, onDone, secrets }: { onClose: () => void; onDone?: () => void; secrets?: boolean }) {
  const t = useT();
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent title={t.routines.page.connect} description={t.routines.addRoutine.description}>
        {secrets === false && <Alert tone="warning" title={t.routines.page.noSecrets} />}
        <RoutineForm
          onDone={(routine) => {
            onDone?.();
            navigate(`/routines/${routine.id}`);
          }}
          onCancel={onClose}
        />
      </DialogContent>
    </Dialog>
  );
}

/** A routine's name, what it does, its API trigger and its token. */
function RoutineForm({ onDone, onCancel }: { onDone: (routine: Routine) => void; onCancel: () => void }) {
  const t = useT();
  const w = t.routines.addRoutine;
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [url, setUrl] = useState('');
  const [token, setToken] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const { routine } = await api<{ routine: Routine }>('/api/routines', { body: { name, description, url, token } });
      onDone(routine);
    } catch (err) {
      setError(errorText(err));
      setBusy(false);
    }
  }

  return (
    <form className="space-y-4" onSubmit={submit}>
      {error && <Alert tone="danger" title={error} />}
      <Input label={w.name} value={name} onChange={(e) => setName(e.target.value)} placeholder={w.namePlaceholder} autoFocus />
      <Textarea
        label={w.whatItDoes}
        value={description}
        onChange={(e) => setDescription(e.target.value)}
        description={w.whatItDoesHint}
        rows={3}
      />
      <Input
        label={w.url}
        value={url}
        onChange={(e) => setUrl(e.target.value)}
        placeholder="https://api.anthropic.com/v1/claude_code/routines/trig_…/fire"
      />
      <PasswordField
        label={w.token}
        value={token}
        onChange={(e) => setToken(e.target.value)}
        autoComplete="off"
        description={w.tokenHint}
      />
      <div className="flex flex-wrap gap-2">
        <Button type="submit" loading={busy} disabled={!name.trim() || !url.trim() || !token.trim()}>
          {w.connect}
        </Button>
        <Button type="button" variant="ghost" onClick={onCancel} disabled={busy}>
          {t.common.actions.cancel}
        </Button>
      </div>
    </form>
  );
}

/** Someone else's routine the person may start: its page, whose it is, and what is left of today's limit. */
export function SharedRoutineRow({ routine: r, onChange }: { routine: SharedRoutine; onChange: () => void }) {
  const t = useT();
  const w = t.routines.sharedRow;
  const [running, setRunning] = useState(false);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ tone: 'success' | 'danger'; text: string } | null>(null);
  const usedUp = !!r.per_day && r.used_today >= r.per_day;

  async function start() {
    setBusy(true);
    setNotice(null);
    try {
      await api(`/api/routines/${r.id}/run`, { body: { text } });
      setRunning(false);
      setText('');
      setNotice({ tone: 'success', text: w.started });
    } catch (err) {
      setNotice({ tone: 'danger', text: errorText(err) });
    } finally {
      setBusy(false);
      onChange();
    }
  }

  return (
    <li className="space-y-3 py-3">
      <div className="flex flex-wrap items-start gap-3">
        <div className="min-w-0 flex-1">
          <p className="m-0 font-medium">
            <Link href={`/routines/${r.id}`} className="link">
              {r.name}
            </Link>
            {!r.enabled && (
              <Badge size="sm" tone="warning" className="ml-2">
                {t.routines.paused}
              </Badge>
            )}
          </p>
          {r.description && <p className="muted m-0 text-sm">{r.description}</p>}
          <p className="muted m-0 text-xs">
            {w.from(r.owner?.name ?? w.someone)}
            {r.via ? ` · ${t.routines.through(r.via.name)}` : ''} · {w.usage(r.used_today, r.per_day)}
          </p>
        </div>
        {!running && <IconButton label={t.routines.start} icon={Play} disabled={!r.enabled || usedUp} onClick={() => setRunning(true)} />}
      </div>
      {notice && <Alert tone={notice.tone} title={notice.text} onDismiss={() => setNotice(null)} />}
      {running && (
        <div className="space-y-3">
          <Textarea label={t.routines.textLabel} value={text} onChange={(e) => setText(e.target.value)} rows={3} />
          <div className="flex gap-2">
            <Button loading={busy} onClick={() => void start()}>
              {t.routines.start}
            </Button>
            <Button variant="ghost" onClick={() => setRunning(false)} disabled={busy}>
              {t.common.actions.cancel}
            </Button>
          </div>
        </div>
      )}
    </li>
  );
}
